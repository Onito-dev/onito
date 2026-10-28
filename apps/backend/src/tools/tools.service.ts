import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, PayloadTooLargeException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { audioMetadataSchema, syncSchema, SyncBody } from "./tools.schema";

type Tx = Prisma.TransactionClient;
const MAX_AUDIO = 80 * 1024 * 1024;
function audioMime(b: Buffer): string | null {
  if (b.subarray(0, 3).toString() === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  if (b.subarray(0, 4).toString() === "OggS") return "audio/ogg";
  if (b.subarray(0, 4).toString() === "fLaC") return "audio/flac";
  if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WAVE") return "audio/wav";
  if (b.subarray(4, 8).toString() === "ftyp") return "audio/mp4";
  return null;
}
@Injectable()
export class ToolsService {
  constructor(private readonly db: PrismaService) {}
  private async lock(tx: Tx, userId: string) {
    await tx.toolsAccount.upsert({ where: { userId }, create: { userId }, update: {} });
    await tx.$queryRaw`SELECT user_id FROM tools_accounts WHERE user_id = ${userId}::uuid FOR UPDATE`;
  }
  async state(userId: string, rawSince?: string) {
    if (rawSince && (!/^\d{1,10}$/.test(rawSince) || Number(rawSince) > 2147483647)) throw new BadRequestException("نسخهٔ همگام‌سازی معتبر نیست.");
    const since = Number(rawSince || 0);
    return this.db.$transaction(async tx => {
      const account = await tx.toolsAccount.findUnique({ where: { userId } });
      const revision = account?.revision || 0;
      if (since > revision) throw new ConflictException("نسخهٔ دستگاه از سرور جدیدتر است؛ داده‌ها را دوباره دریافت کن.");
      const records = await tx.toolsRecord.findMany({ where: { userId, changedAtRevision: { gt: since, lte: revision } }, orderBy: [{ changedAtRevision: "asc" }, { key: "asc" }] });
      return { accountId: userId, revision, records: records.map(({ userId: _, changedAtRevision: __, ...r }) => r) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
  async sync(userId: string, input: SyncBody) {
    const parsed = syncSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException("اطلاعات همگام‌سازی معتبر نیست.");
    const body = parsed.data;
    if (body.accountId !== userId) throw new ForbiddenException("حساب تغییر کرده؛ صفحه را دوباره باز کن.");
    const hash = createHash("sha256").update(JSON.stringify(body.mutations)).digest("hex");
    return this.db.$transaction(async tx => {
      await this.lock(tx, userId);
      const receipt = await tx.toolsOperation.findUnique({ where: { userId_requestId: { userId, requestId: body.requestId } } });
      if (receipt) {
        if (receipt.hash !== hash) throw new ConflictException("شناسهٔ درخواست قبلاً استفاده شده است.");
        return receipt.result;
      }
      const shelfCount = await tx.toolsRecord.count({ where: { userId, collection: "shelf", deleted: false } });
      let nextCount = shelfCount;
      const account = await tx.toolsAccount.update({ where: { userId }, data: { revision: { increment: 1 } } });
      const records = [];
      for (const m of body.mutations) {
        const where = { userId_collection_key: { userId, collection: m.collection, key: m.key } };
        const previous = await tx.toolsRecord.findUnique({ where });
        if ((previous?.version || 0) !== m.baseVersion) throw new ConflictException("این داده در دستگاه دیگری تغییر کرده؛ نسخهٔ جدید را دریافت کن.");
        if (m.collection === "shelf") nextCount += (m.data === null ? 0 : 1) - (previous && !previous.deleted ? 1 : 0);
        if (nextCount > 2000) throw new BadRequestException("سقف شلف دو هزار نسخه است.");
        if (m.collection === "audio") await tx.toolsAudio.deleteMany({ where: { userId, id: m.key } });
        const data = m.data === null ? Prisma.DbNull : m.data as Prisma.InputJsonValue;
        const row = await tx.toolsRecord.upsert({ where, create: { userId, collection: m.collection, key: m.key, data, deleted: m.data === null, version: 1, changedAtRevision: account.revision }, update: { data, deleted: m.data === null, version: { increment: 1 }, changedAtRevision: account.revision } });
        const { userId: _, changedAtRevision: __, ...record } = row; records.push(record);
      }
      const result = { accountId: userId, revision: account.revision, records };
      await tx.toolsOperation.create({ data: { userId, requestId: body.requestId, hash, result: result as unknown as Prisma.InputJsonValue } });
      // Receipts cover retries and legacy imports without unbounded growth.
      await tx.toolsOperation.deleteMany({ where: { userId, createdAt: { lt: new Date(Date.now() - 30 * 86400000) } } });
      return result;
    });
  }
  async upload(userId: string, accountId: string, id: string, raw: string, bytes: unknown, contentType: string) {
    if (accountId !== userId) throw new ForbiddenException("حساب تغییر کرده است.");
    let metadata: unknown; try { metadata = JSON.parse(decodeURIComponent(raw)); } catch { throw new BadRequestException("مشخصات فایل معتبر نیست."); }
    const result = audioMetadataSchema.safeParse(metadata);
    if (!result.success || result.data.id !== id) throw new BadRequestException("مشخصات فایل معتبر نیست.");
    if (!Buffer.isBuffer(bytes) || !bytes.length || !contentType.startsWith("audio/")) throw new BadRequestException("فایل صوتی معتبر ارسال کن.");
    if (bytes.length > MAX_AUDIO) throw new PayloadTooLargeException("سقف هر فایل ۸۰ مگابایت است.");
    const mime = audioMime(bytes); if (!mime) throw new BadRequestException("فرمت فایل صوتی پشتیبانی نمی‌شود.");
    const hash = createHash("sha256").update(bytes).digest("hex");
    return this.db.$transaction(async tx => {
      await this.lock(tx, userId);
      const existing = await tx.toolsAudio.findUnique({ where: { userId_id: { userId, id } }, select: { hash: true } });
      if (existing) {
        if (existing.hash !== hash) throw new ConflictException("این شناسه فایل دیگری دارد.");
        const record = await tx.toolsRecord.findUniqueOrThrow({ where: { userId_collection_key: { userId, collection: "audio", key: id } } });
        const account = await tx.toolsAccount.findUniqueOrThrow({ where: { userId } });
        const { userId: _, changedAtRevision: __, ...row } = record;
        return { accountId: userId, revision: account.revision, records: [row] };
      }
      const usage = await tx.toolsAudio.aggregate({ where: { userId }, _sum: { size: true }, _count: true });
      if (usage._count >= 100 || (usage._sum.size || 0) + bytes.length > 512 * 1024 * 1024) throw new PayloadTooLargeException("سقف کتابخانهٔ شخصی ۱۰۰ فایل و ۵۱۲ مگابایت است.");
      await tx.toolsAudio.create({ data: { userId, id, bytes: new Uint8Array(bytes), size: bytes.length, mime, hash } });
      const account = await tx.toolsAccount.update({ where: { userId }, data: { revision: { increment: 1 } } });
      const row = await tx.toolsRecord.upsert({ where: { userId_collection_key: { userId, collection: "audio", key: id } }, create: { userId, collection: "audio", key: id, data: result.data, version: 1, changedAtRevision: account.revision }, update: { data: result.data, version: { increment: 1 }, deleted: false, changedAtRevision: account.revision } });
      const { userId: _, changedAtRevision: __, ...record } = row;
      return { accountId: userId, revision: account.revision, records: [record] };
    }, { timeout: 30000 });
  }
  async audio(userId: string, id: string) {
    const file = await this.db.toolsAudio.findUnique({ where: { userId_id: { userId, id } } });
    if (!file) throw new NotFoundException("فایل در این حساب پیدا نشد.");
    return file;
  }
}
