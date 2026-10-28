import { createHash } from "node:crypto";
import { musicUploadBodySchema } from "@onito/shared-types";
import { musicMime } from "./music-audio";
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, PayloadTooLargeException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ModerateMusicBody, SuggestMusicBody } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";

type PublicTrack = { id: string; gameSlug: string; title: string; source: string; preset: string | null; url: string | null; duration: number; credit: string | null; uploaded: boolean; likes: number; dislikes: number; score: number; myVote: number };
@Injectable()
export class MusicService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}
  private gameSlug(value: string) { if (!value || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) || value.length > 80) throw new BadRequestException("شناسهٔ بازی معتبر نیست."); return value; }
  private id(value: string) { if (!value || value.length > 180 || !/^[a-z0-9:-]+$/i.test(value)) throw new BadRequestException("شناسهٔ قطعه معتبر نیست."); return value; }

  async list(gameSlug: string, user?: AuthUser): Promise<PublicTrack[]> {
    this.gameSlug(gameSlug);
    // Ranking and pagination happen in PostgreSQL; no pending row or private author data is selected.
    return this.prisma.$queryRaw<PublicTrack[]>`
      SELECT t.id, t.game_slug AS "gameSlug", t.title, t.source, t.preset,
        t.audio_url AS url, t.duration, t.credit, EXISTS (SELECT 1 FROM music_files f WHERE f.track_id=t.id) AS uploaded,
        (COUNT(v.user_id) FILTER (WHERE v.value=1))::int AS likes,
        (COUNT(v.user_id) FILTER (WHERE v.value=-1))::int AS dislikes,
        COALESCE(SUM(v.value),0)::int AS score,
        COALESCE(MAX(v.value) FILTER (WHERE v.user_id=${user?.id ?? null}::uuid),0)::int AS "myVote"
      FROM music_tracks t LEFT JOIN music_votes v ON v.track_id=t.id
      WHERE t.status='approved' AND t.game_slug=${gameSlug}
      GROUP BY t.id ORDER BY score DESC, likes DESC, t.created_at ASC, t.id ASC LIMIT 200`;
  }
  async vote(id: string, value: -1 | 0 | 1, user: AuthUser) {
    this.id(id);
    return this.prisma.$transaction(async tx => {
      // The same row lock is used by moderation: a revoked track cannot accept a racing vote.
      const rows = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM music_tracks WHERE id=${id} FOR UPDATE`;
      if (rows[0]?.status !== "approved") throw new NotFoundException("این قطعه برای رأی‌دادن در دسترس نیست.");
      if (value === 0) await tx.musicVote.deleteMany({ where: { trackId: id, userId: user.id } });
      else await tx.musicVote.upsert({ where: { trackId_userId: { trackId: id, userId: user.id } }, create: { trackId: id, userId: user.id, value }, update: { value } });
      const counts = await tx.musicVote.groupBy({ by: ["value"], where: { trackId: id }, _count: { _all: true } });
      const likes = counts.find(row => row.value === 1)?._count._all || 0; const dislikes = counts.find(row => row.value === -1)?._count._all || 0;
      return { id, likes, dislikes, score: likes - dislikes, myVote: value };
    });
  }
  async suggest(body: SuggestMusicBody, user: AuthUser, ip?: string) {
    this.gameSlug(body.gameSlug);
    const pending = await this.prisma.musicTrack.count({ where: { authorId: user.id, status: "pending" } });
    if (pending >= 20) throw new BadRequestException("ابتدا منتظر بررسی پیشنهادهای قبلی بمانید.");
    try {
      // Never spread a request into a DB row. Status, identity and duration are server-owned.
      const track = await this.prisma.musicTrack.create({ data: { gameSlug: body.gameSlug, title: body.title, audioUrl: body.audioUrl, credit: body.credit, note: body.note, source: "catalog", status: "pending", duration: 0, authorId: user.id }, select: { id: true, gameSlug: true, title: true, status: true, createdAt: true, rejectionReason: true } });
      await this.audit.write({ actor: user, ip, action: "music.suggest", entityKind: "music_track", entityId: track.id });
      return track;
    } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("این موسیقی برای همین بازی قبلاً پیشنهاد شده است."); throw error; }
  }
  private uploaded(row: { audioUrl: string | null }) { return Boolean(row.audioUrl?.startsWith('/api/v1/music/tracks/')); }
  async upload(rawMetadata: string, accountId: string, bytes: unknown, contentType: string, user: AuthUser, ip?: string) {
    if (accountId !== user.id) throw new ForbiddenException('حساب تغییر کرده است.');
    let input: unknown; try { input = JSON.parse(decodeURIComponent(rawMetadata)); } catch { throw new BadRequestException('مشخصات فایل معتبر نیست.'); }
    const parsed = musicUploadBodySchema.safeParse(input); if (!parsed.success) throw new BadRequestException('مشخصات پیشنهاد معتبر نیست.');
    const body = parsed.data;
    if (!Buffer.isBuffer(bytes) || !bytes.length || !contentType.startsWith('audio/')) throw new BadRequestException('فایل صوتی معتبر انتخاب کن.');
    if (bytes.length > 80 * 1024 * 1024) throw new PayloadTooLargeException('حداکثر اندازهٔ فایل ۸۰ مگابایت است.');
    const mime = musicMime(bytes); if (!mime) throw new BadRequestException('فرمت فایل صوتی پشتیبانی نمی‌شود.');
    const hash = createHash('sha256').update(bytes).digest('hex'), metadataHash = createHash('sha256').update(JSON.stringify(body)).digest('hex');
    const result = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id}::uuid FOR UPDATE`;
      const existing = await tx.musicTrack.findUnique({ where: { id: body.id }, include: { file: { select: { hash: true, metadataHash: true } } } });
      if (existing) {
        if (existing.authorId !== user.id || !existing.file || existing.file.hash !== hash || existing.file.metadataHash !== metadataHash) throw new ConflictException('شناسهٔ پیشنهاد قبلاً استفاده شده است.');
        const { id, gameSlug, title, status, createdAt, rejectionReason } = existing; return { id, gameSlug, title, status, createdAt, rejectionReason };
      }
      const pending = await tx.musicTrack.count({ where: { authorId: user.id, status: 'pending' } });
      if (pending >= 20) throw new BadRequestException('ابتدا منتظر بررسی پیشنهادهای قبلی بمانید.');
      const usage = await tx.musicFile.aggregate({ where: { track: { authorId: user.id } }, _sum: { size: true } });
      if ((usage._sum.size || 0) + bytes.length > 512 * 1024 * 1024) throw new PayloadTooLargeException('سقف فایل‌های پیشنهادی حساب ۵۱۲ مگابایت است.');
      return tx.musicTrack.create({ data: { id: body.id, gameSlug: body.gameSlug, title: body.title, audioUrl: `/api/v1/music/tracks/${body.id}/audio`, source: 'catalog', status: 'pending', duration: 0, authorId: user.id, credit: body.credit, note: body.note,
        file: { create: { bytes, size: bytes.length, mime, hash, metadataHash } } }, select: { id: true, gameSlug: true, title: true, status: true, createdAt: true, rejectionReason: true } });
    });
    await this.audit.write({ actor: user, ip, action: 'music.suggest.upload', entityKind: 'music_track', entityId: result.id });
    return result;
  }
  async audio(id: string, user?: AuthUser) {
    this.id(id);
    const track = await this.prisma.musicTrack.findUnique({ where: { id }, select: { status: true, authorId: true } });
    const moderator = user && (user.roles.some(role => ['admin', 'super_admin'].includes(role)) || user.permissions.includes('music.moderate'));
    if (!track || track.status !== 'approved' && track.authorId !== user?.id && !moderator) throw new NotFoundException('فایل در دسترس نیست.');
    const file = await this.prisma.musicFile.findUnique({ where: { trackId: id } }); if (!file) throw new NotFoundException('فایل در دسترس نیست.');
    return file;
  }

  mine(user: AuthUser) { return this.prisma.musicTrack.findMany({ where: { authorId: user.id, source: "catalog" }, select: { id: true, gameSlug: true, title: true, status: true, rejectionReason: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 100 }); }
  async moderation(status = "pending", rawPage = "1") {
    if (!["pending", "approved", "rejected"].includes(status)) throw new BadRequestException("وضعیت معتبر نیست.");
    const page = Number(rawPage); if (!Number.isInteger(page) || page < 1 || page > 100000) throw new BadRequestException("شمارهٔ صفحه معتبر نیست.");
    const where = { source: "catalog", status };
    const [data, total] = await Promise.all([this.prisma.musicTrack.findMany({ where, orderBy: { createdAt: "asc" }, skip: (page - 1) * 20, take: 20, include: { author: { select: { displayName: true } } } }), this.prisma.musicTrack.count({ where })]);
    return { data: data.map(track => ({ ...track, uploaded: this.uploaded(track) })), total, page, totalPages: Math.ceil(total / 20) };
  }
  async moderate(id: string, body: ModerateMusicBody, user: AuthUser, ip?: string, communityRequest?: { requestId: string; updatedAt: string }) {
    this.id(id);
    const result = await this.prisma.$transaction(async tx => {
      // community moderation receipt: lock identity before track, like other community mutations.
      const requestHash = createHash('sha256').update(JSON.stringify({ id, body, updatedAt: communityRequest?.updatedAt })).digest('hex');
      if (communityRequest) {
        await tx.$queryRaw`SELECT id FROM users WHERE id=${user.id}::uuid FOR UPDATE`;
        const receipt = await tx.communityOperation.findUnique({ where: { actorId_requestId: { actorId: user.id, requestId: communityRequest.requestId } } });
        if (receipt) { if (receipt.hash !== requestHash) throw new ConflictException('شناسهٔ درخواست استفاده شده است.'); return { track: { status: (receipt.result as {status:string}).status } }; }
      }
      await tx.$queryRaw`SELECT id FROM music_tracks WHERE id=${id} FOR UPDATE`;
      const previous = await tx.musicTrack.findUnique({ where: { id } });
      if (communityRequest && previous?.updatedAt.toISOString() !== communityRequest.updatedAt) throw new ConflictException("قطعه تغییر کرده است؛ دوباره دریافت کنید.");
      if (!previous || previous.source !== "catalog") throw new NotFoundException("پیشنهاد پیدا نشد.");
      if (body.status === "approved" && (!previous.audioUrl || !body.duration)) throw new BadRequestException("فایل و مدت واقعی آن را بررسی کنید.");
      const track = await tx.musicTrack.update({ where: { id }, data: { status: body.status, duration: body.status === "approved" ? body.duration : previous.duration, moderatedById: user.id, moderatedAt: new Date(), rejectionReason: body.status === "rejected" ? body.reason : null } });
      await tx.auditLog.create({ data: { userId: user.id, roleSlug: user.roles[0], ip, action: "music.moderate", entityKind: "music_track", entityId: id, previousValue: { status: previous.status }, newValue: { status: track.status, reason: track.rejectionReason } } });
      if (communityRequest) await tx.communityOperation.create({ data: { actorId: user.id, requestId: communityRequest.requestId, hash: requestHash, result: { id, status: track.status } } });
      return { previous, track };
    });
    return { id, status: result.track.status };
  }
}
