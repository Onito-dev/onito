import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, HttpException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { Prisma, type GameRoom, type GameMember } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createScoreState, applyScoreAction, totalScore, type ScoreState, type ScoreAction } from './scoring-engine';
import { createSchema, commandSchema, type CreateBody, type CommandBody } from './sessions.schema';
import { shelfSchema } from '../tools/tools.schema';
type Tx = Prisma.TransactionClient;
type Room = GameRoom & { members: GameMember[] };
const json = (v: unknown) => v as Prisma.InputJsonValue;
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
function inviteCode() { const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...randomBytes(10)].map(n => alphabet[n % 32]).join(''); }
@Injectable()
export class SessionsService {
  constructor(private readonly db: PrismaService) {}
  private project(room: Room, userId: string) {
    const member = room.members.find(m => m.userId === userId);
    if (!member) throw new NotFoundException('جلسه در دسترس نیست.');
    const state = room.state as unknown as ScoreState;
    const host = room.hostId === userId;
    const base = { id: room.id, title: room.title, gameSlug: room.gameSlug, revision: room.revision, createdAt: room.createdAt.toISOString(), role: member.role, seatId: member.seatId, shelfId: member.shelfId };
    if (member.role === 'pending') return { ...base, state: null, members: [], invite: null };
    const { secrets, undo, ...publicState } = state;
    return { ...base, state: { ...publicState, undoAvailable: host && undo.length > 0, privatePoints: Object.fromEntries(state.seats.filter(s => state.phase === 'finished' || room.members.some(m => m.seatId === s.id && m.userId === userId) || (host && !room.members.some(m => m.role !== 'pending' && m.seatId === s.id))).map(s => [s.id, secrets[s.id] || 0])), totals: Object.fromEntries(state.seats.map(s => [s.id, totalScore(state, s.id, state.phase === 'finished' ? secrets[s.id] || 0 : 0)])) },
      members: room.members.filter(m => host || m.role !== 'pending').map(m => ({ userId: m.userId, name: m.name, seatId: m.seatId, role: m.role })),
      invite: host && state.phase === 'lobby' ? { code: room.inviteCode, expiresAt: room.inviteExpiresAt.toISOString() } : null };
  }
  async list(userId: string) {
    const rooms = await this.db.gameRoom.findMany({ where: { members: { some: { userId } } }, include: { members: { where: { userId } } }, orderBy: { updatedAt: 'desc' }, take: 100 });
    return rooms.map(r => ({ id: r.id, title: r.title, gameSlug: r.gameSlug, phase: (r.state as unknown as ScoreState).phase, createdAt: r.createdAt.toISOString(), results: r.members[0].role !== 'pending' && (r.state as unknown as ScoreState).phase === 'finished' ? (r.state as unknown as ScoreState).results.map(result => ({ ...result, name: (r.state as unknown as ScoreState).seats.find(s => s.id === result.seatId)?.name })) : [], role: r.members[0].role }));
  }
  async get(userId: string, id: string) {
    const room = await this.db.gameRoom.findUnique({ where: { id }, include: { members: true } }); if (!room) throw new NotFoundException('جلسه پیدا نشد.'); return this.project(room, userId);
  }
  private async shelf(tx: Tx, userId: string, shelfId: string | null, slug: string | null) {
    if (!shelfId) return;
    const row = await tx.toolsRecord.findUnique({ where: { userId_collection_key: { userId, collection: 'shelf', key: shelfId } } });
    const entry = row?.data as Record<string, unknown> | null;
    if (!row || row.deleted || !entry || entry.gameSlug !== slug || !['owned', 'trade'].includes(String(entry.status))) throw new BadRequestException('نسخهٔ انتخابی باید از شلف خودت و متعلق به همین بازی باشد.');
  }
  async create(userId: string, input: CreateBody) {
    const parsed = createSchema.safeParse(input); if (!parsed.success) throw new BadRequestException('اطلاعات جلسه معتبر نیست.'); const body = parsed.data;
    if (body.accountId !== userId) throw new ForbiddenException('حساب تغییر کرده است.');
    if (body.rules === 'catan-base' && body.gameSlug !== 'catan') throw new BadRequestException('این قوانین برای کتان پایه است.');
    let state: ScoreState; try { state = createScoreState(body.rules, body.seats, body.fields, body.lowerWins); } catch (e) { throw new BadRequestException((e as Error).message); }
    const room = await this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const existing = await tx.gameRoom.findUnique({ where: { id: body.id }, include: { members: true } });
      if (existing) { if (existing.hostId !== userId || existing.createHash !== digest(body)) throw new ConflictException('شناسهٔ جلسه قبلاً استفاده شده است.'); return existing; }
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(7291027)::text`;
      const binding = body.gameSlug ? await tx.communityScoringBinding.findUnique({ where: { gameSlug: body.gameSlug } }) : null;
      if (binding && (body.rules === binding.packId && (!binding.enabled || binding.version !== 1) || body.rules !== 'generic' && binding.packId !== body.rules)) throw new BadRequestException('این بسته برای ساخت جلسهٔ جدید این بازی در دسترس نیست.');
      const count = await tx.gameRoom.count({ where: { hostId: userId, createdAt: { gte: new Date(Date.now() - 86400000) } } }); if (count >= 100) throw new HttpException('امروز به سقف ساخت جلسه رسیده‌ای.', 429);
      await this.shelf(tx, userId, body.shelfId, body.gameSlug);
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
      return tx.gameRoom.create({ data: { id: body.id, hostId: userId, title: body.title, gameSlug: body.gameSlug, state: json(state), createHash: digest(body), inviteCode: inviteCode(), inviteExpiresAt: new Date(Date.now() + 86400000), members: { create: { userId, name: user.displayName || body.seats[0].name, role: 'host', seatId: body.seats[0].id, shelfId: body.shelfId } } }, include: { members: true } });
    }); return this.project(room, userId);
  }
  async join(userId: string, code: string, accountId: string) {
    if (accountId !== userId) throw new ForbiddenException('حساب تغییر کرده است.');
    return this.db.$transaction(async tx => {
      const found = await tx.gameRoom.findUnique({ where: { inviteCode: code } }); if (!found) throw new NotFoundException('کد دعوت معتبر نیست.');
      await tx.$queryRaw`SELECT id FROM game_rooms WHERE id = ${found.id}::uuid FOR UPDATE`;
      const room = await tx.gameRoom.findUniqueOrThrow({ where: { id: found.id }, include: { members: true } });
      // Recheck after acquiring the lock: a concurrent rotation/start revokes the invite.
      if (room.inviteCode !== code || room.inviteExpiresAt < new Date()) throw new BadRequestException('دعوت منقضی شده است.');
      if (room.members.some(m => m.userId === userId)) return this.project(room, userId);
      if ((room.state as unknown as ScoreState).phase !== 'lobby' || room.members.length >= 24) throw new BadRequestException('پذیرش بازیکن جدید بسته است.');
      const pending = await tx.gameMember.count({ where: { userId, role: 'pending' } }); if (pending >= 10) throw new HttpException('ابتدا درخواست‌های قبلی را تعیین تکلیف کن.', 429);
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
      await tx.gameMember.create({ data: { roomId: room.id, userId, name: user.displayName || 'بازیکن اونیتو', role: 'pending' } });
      const updated = await tx.gameRoom.update({ where: { id: room.id }, data: { revision: { increment: 1 } }, include: { members: true } }); return this.project(updated, userId);
    });
  }
  /** Same lock order as account sync, sorted across all participants to avoid deadlocks. */
  private async recordPlays(tx: Tx, room: Room) {
    const state = room.state as unknown as ScoreState;
    for (const member of [...room.members].filter(m => m.role !== 'pending' && m.shelfId).sort((a, b) => a.userId.localeCompare(b.userId))) {
      await tx.toolsAccount.upsert({ where: { userId: member.userId }, create: { userId: member.userId }, update: {} });
      await tx.$queryRaw`SELECT user_id FROM tools_accounts WHERE user_id = ${member.userId}::uuid FOR UPDATE`;
      const where = { userId_collection_key: { userId: member.userId, collection: 'shelf', key: member.shelfId! } };
      const row = await tx.toolsRecord.findUnique({ where }); const entry = row?.data as Record<string, unknown> | null;
      if (!row || row.deleted || !entry || entry.gameSlug !== room.gameSlug) continue;
      const plays = Array.isArray(entry.plays) ? entry.plays : []; if (plays.some(p => p.id === room.id) || plays.length >= 1000) continue;
      const own = state.results.find(r => r.seatId === member.seatId);
      const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(state.finishedAt!));
      const duration = Math.max(1, Math.round(state.elapsedMs / 60000));
      const play = { id: room.id, date, players: state.seats.length, minutes: duration <= 10080 ? duration : null, note: `${room.title} · ${own?.score ?? 0} امتیاز${own?.winner ? ' · برنده' : ''}` };
      const updated = shelfSchema.safeParse({ ...entry, plays: [play, ...plays], updatedAt: new Date().toISOString() });
      if (!updated.success) continue;
      const account = await tx.toolsAccount.update({ where: { userId: member.userId }, data: { revision: { increment: 1 } } });
      await tx.toolsRecord.update({ where, data: { data: json(updated.data), version: { increment: 1 }, changedAtRevision: account.revision } });
    }
  }
  async command(userId: string, id: string, input: CommandBody) {
    const parsed = commandSchema.safeParse(input); if (!parsed.success) throw new BadRequestException('فرمان معتبر نیست.'); const body = parsed.data;
    if (body.accountId !== userId) throw new ForbiddenException('حساب تغییر کرده است.');
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM game_rooms WHERE id = ${id}::uuid FOR UPDATE`;
      let room = await tx.gameRoom.findUnique({ where: { id }, include: { members: true } }); if (!room) throw new NotFoundException('جلسه پیدا نشد.');
      const member = room.members.find(m => m.userId === userId); if (!member || member.role === 'pending') throw new ForbiddenException('اجازهٔ ویرایش این جلسه را نداری.');
      const receipt = await tx.gameCommand.findUnique({ where: { roomId_userId_requestId: { roomId: id, userId, requestId: body.requestId } } });
      if (receipt) { if (receipt.hash !== digest(body)) throw new ConflictException('شناسهٔ فرمان قبلاً استفاده شده است.'); return this.project(room, userId); }
      if (room.revision !== body.revision) throw new ConflictException('جلسه تغییر کرده است؛ آخرین وضعیت را ببین و دوباره تلاش کن.');
      const state = room.state as unknown as ScoreState; const action = body.action; const host = room.hostId === userId;
      const ownsSeat = 'seatId' in action && action.seatId === member.seatId;
      const guestSeat = 'seatId' in action && !room.members.some(m => m.role !== 'pending' && m.seatId === action.seatId);
      const privateAllowed = action.type === 'secret' && (ownsSeat || host && guestSeat);
      const publicAllowed = ['field', 'upgrade'].includes(action.type) && state.selfEdit && ownsSeat;
      const ownVictory = action.type === 'finish' && state.rules.id === 'catan-base' && action.winner === member.seatId;
      if (!host && !privateAllowed && !publicAllowed && !ownVictory && action.type !== 'shelf') throw new ForbiddenException('این کار در اختیار میزبان است.');
      if (action.type === 'secret' && !privateAllowed) throw new ForbiddenException('امتیاز مخفی فقط برای خود بازیکن قابل ویرایش است.');
      if (state.phase === 'finished' && action.type !== 'shelf') throw new BadRequestException('جلسه پایان یافته است.');
      if (action.type === 'admit' || action.type === 'reject') {
        if (state.phase !== 'lobby') throw new BadRequestException('عضویت فقط پیش از شروع بازی تغییر می‌کند.');
        const target = room.members.find(m => m.userId === action.userId && m.role === 'pending'); if (!target) throw new BadRequestException('درخواست عضویت پیدا نشد.');
        if (action.type === 'reject') await tx.gameMember.delete({ where: { roomId_userId: { roomId: id, userId: action.userId } } });
        else {
          if (!state.seats.some(s => s.id === action.seatId) || room.members.some(m => m.seatId === action.seatId)) throw new BadRequestException('این جایگاه قابل انتخاب نیست.');
          await tx.gameMember.update({ where: { roomId_userId: { roomId: id, userId: action.userId } }, data: { role: 'player', seatId: action.seatId } });
        }
      } else if (action.type === 'shelf') {
        if (state.phase === 'finished' && member.shelfId !== null && action.shelfId !== member.shelfId) throw new BadRequestException('نسخهٔ شلف این نتیجه قبلاً ثبت شده است.');
        await this.shelf(tx, userId, action.shelfId, room.gameSlug);
        await tx.gameMember.update({ where: { roomId_userId: { roomId: id, userId } }, data: { shelfId: action.shelfId } });
      } else if (action.type === 'invite') {
        if (state.phase !== 'lobby') throw new BadRequestException('دعوت فقط پیش از شروع بازی فعال است.');
        room = await tx.gameRoom.update({ where: { id }, data: { inviteCode: inviteCode(), inviteExpiresAt: new Date(Date.now() + 86400000) }, include: { members: true } });
      } else {
        try { const next = applyScoreAction(state, action as ScoreAction, member.name, Date.now()); room = await tx.gameRoom.update({ where: { id }, data: { state: json(next) }, include: { members: true } }); }
        catch (e) { throw new BadRequestException((e as Error).message); }
      }
      const updated = await tx.gameRoom.update({ where: { id }, data: { revision: { increment: 1 } }, include: { members: true } });
      if ((updated.state as unknown as ScoreState).phase === 'finished' && ['finish', 'shelf'].includes(action.type)) await this.recordPlays(tx, updated);
      await tx.gameCommand.create({ data: { roomId: id, userId, requestId: body.requestId, hash: digest(body) } });
      return this.project(updated, userId);
    });
  }
}
