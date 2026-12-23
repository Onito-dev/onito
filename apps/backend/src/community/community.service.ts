import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type CommunityDocument } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { SCORING_PACKS } from '../sessions/scoring-engine';
import { gameSchema, articleSchema, gameDraftSchema, articleDraftSchema, gameImportSchema, querySchema, saveSchema, gameRemovalSchema, gamesRemovalSchema, linksSchema, musicEditSchema, supportSchema, bindingSchema } from './community.schema';
import { CommunityBggService } from './community-bgg.service';
type Tx = Prisma.TransactionClient;
type EditionRating = { id: string; name: string; producerName: string | null; language: string; year: number | null; averageRating: number | null; ratingCount: number; myRating: number | null; strengths: string[]; weaknesses: string[]; fixedBugs: string[] };
const reviewPageSize = 5;
const reviewContent = { body: true, images: true, createdAt: true } as const;
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export const permits = (u: AuthUser, p: string) => u.roles.some(r => ['admin','super_admin'].includes(r)) || u.permissions.includes(p);
const permission = (kind: string, operation: string) => `community.${kind === 'game' ? 'games' : 'articles'}.${operation}`;
@Injectable()
export class CommunityService {
 constructor(private readonly db: PrismaService, private readonly bgg: CommunityBggService) {}
 private kind(value: string) { if (!['game','article'].includes(value)) throw new BadRequestException('نوع محتوا معتبر نیست.'); return value; }
 private parsed<T>(schema: { safeParse: (v: unknown) => { success: boolean; data?: T; error?: { issues: unknown } } }, value: unknown): T {
  const result = schema.safeParse(value); if (!result.success) {
   const fields:Record<string,string>={title:'عنوان',slug:'آدرس',bggId:'شناسهٔ BGG',description:'توضیح کامل',players:'تعداد بازیکن',minutes:'زمان',age:'سن',year:'سال انتشار',cover:'تصویر',image:'تصویر',source:'منبع اصلی',sources:'منابع',sections:'بدنهٔ نوشته',relatedGames:'بازی‌های مرتبط',publishedAt:'تاریخ انتشار',updatedAt:'تاریخ بازبینی',seo:'سئو',revision:'نسخهٔ اطلاعات',publishAt:'زمان انتشار',data:'محتوا'};
   const issues=result.error?.issues as {path:(string|number)[]}[]|undefined,key=String(issues?.[0]?.path[0]||'');
   throw new BadRequestException({ message: fields[key]?`فیلد «${fields[key]}» معتبر نیست؛ مقدار و محدودهٔ آن را بررسی کنید.`:'اطلاعات معتبر نیست؛ فیلدها را بررسی کنید.', issues });
  } return result.data as T;
 }
 private require(u: AuthUser, p: string) { if (!permits(u,p)) throw new ForbiddenException('مجوز این عملیات را ندارید.'); }
 private audit(tx: Tx, u: AuthUser, action: string, entityKind: string, entityId: string | null, details: unknown) {
  return tx.auditLog.create({ data: { userId: u.id, roleSlug: u.roles[0], action: `community.${action}`, entityKind, entityId, newValue: json(details) } });
 }
 private async operation(u: AuthUser, requestId: string, input: unknown, work: (tx: Tx) => Promise<unknown>, timeout?: number) {
  const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  try { return await this.db.$transaction(async tx => {
   // Serialize receipts per actor, before row locks; no duplicate writes on retry.
   await tx.$queryRaw`SELECT id FROM users WHERE id=${u.id}::uuid FOR UPDATE`;
   const previous = await tx.communityOperation.findUnique({ where: { actorId_requestId: { actorId: u.id, requestId } } });
   if (previous) { if (previous.hash !== hash) throw new ConflictException('شناسهٔ درخواست با دادهٔ دیگری استفاده شده است.'); return previous.result; }
   const result = await work(tx);
   await tx.communityOperation.create({ data: { actorId: u.id, requestId, hash, result: json(result) } }); return result;
  }, timeout === undefined ? undefined : { timeout }); } catch (e) { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('شناسه، BGG یا آدرس قبلاً ثبت شده است.'); throw e; }
 }
 async dashboard(u: AuthUser) {
  await this.releaseDue();
  const count = (p: string, action: () => Promise<number>) => permits(u,p) ? action() : null;
  const [music, games, articles, sessions, shelf] = await Promise.all([
   count('music.moderate', () => this.db.musicTrack.count({ where: { source: 'catalog', status: 'pending' } })),
   count('community.games.read', () => this.db.communityDocument.count({ where: { kind: 'game', status: { in: ['draft','review'] } } })),
   count('community.articles.read', () => this.db.communityDocument.count({ where: { kind: 'article', status: { in: ['draft','review'] } } })),
   count('community.sessions.read', () => this.db.gameRoom.count()),
   count('community.shelf.read', () => this.db.toolsRecord.count({ where: { collection: 'shelf', deleted: false } })),
  ]);
  return { music, games, articles, sessions, shelf, reports: null, toolUsage: null, activity: permits(u,'community.audit.read') ? await this.auditList({ page: 1 }) : null };
 }
 async list(kind: string, query: unknown, u: AuthUser) {
  this.kind(kind); this.require(u, permission(kind,'read')); await this.releaseDue(); const q = this.parsed(querySchema, query);
  if (q.status && !['draft','review','scheduled','published','archived'].includes(q.status) && !(kind === 'game' && q.status === 'current')) throw new BadRequestException('وضعیت معتبر نیست.');
  const status = q.status && q.status !== 'current' ? q.status : kind === 'game' ? { not: 'archived' } : undefined;
  const where: Prisma.CommunityDocumentWhereInput = { kind, ...(status ? { status } : {}), ...(q.q ? { OR: [
   { slug: { contains: q.q, mode: 'insensitive' } }, { data: { path: ['title'], string_contains: q.q } },
   ...(kind === 'game' ? [{ data: { path: ['titleEn'], string_contains: q.q, mode: 'insensitive' as const } },
    ...(/^\d{1,8}$/.test(q.q) ? [{ data: { path: ['bggId'], equals: Number(q.q) } }] : [])] : []),
  ] } : {}) };
  const [data,total] = await this.db.$transaction([this.db.communityDocument.findMany({ where, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], skip: (q.page-1)*20, take: 20 }), this.db.communityDocument.count({ where })]);
  const bggId = (value: Prisma.JsonValue) => (value as { bggId?: number } | null)?.bggId;
  const ratings = kind === 'game' ? await this.bgg.ratings(data.flatMap(row => bggId(row.data) ?? [])) : [];
  const byId = new Map(ratings.map(rating => [rating.bggId, rating]));
  return { data: kind === 'game' ? data.map(row => ({ ...row, bggRating: byId.get(bggId(row.data) ?? 0) })) : data,
   total, page: q.page, totalPages: Math.ceil(total/20) };
 }
 async document(kind: string, id: string, u: AuthUser) {
  this.kind(kind); this.require(u, permission(kind,'read'));
  const row = await this.db.communityDocument.findUnique({ where: { id } }); if (!row || row.kind !== kind) throw new NotFoundException('محتوا پیدا نشد.');
  if (kind !== 'game') return { ...row, editions: [], products: [] };
  const [editions, products] = await Promise.all([
   this.db.communityEdition.findMany({
    where: { gameId: id, removedAt: null },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, producerName: true, language: true, publisherId: true, year: true, strengths: true, weaknesses: true, fixedBugs: true },
   }),
   this.db.communityGameProduct.findMany({ where: { gameId: id }, select: { productId: true, editionId: true } }),
  ]);
  return { ...row, editions, products };
 }
 async save(kind: string, id: string, input: unknown, u: AuthUser) {
  this.kind(kind); this.require(u, permission(kind,'write')); const body = this.parsed(saveSchema, input);
  if (['published','scheduled','archived'].includes(body.status)) this.require(u,permission(kind,'publish'));
  const publishing=['published','scheduled'].includes(body.status);
  const data = kind === 'game' ? publishing ? this.parsed(gameSchema, body.data) : this.parsed(gameDraftSchema, body.data) : publishing ? this.parsed(articleSchema, body.data) : this.parsed(articleDraftSchema, body.data);
  if (data.seo?.canonical) { const canonical=new URL(data.seo.canonical); if(canonical.hostname!=='onito.ir'||canonical.search||canonical.hash||!canonical.pathname.startsWith(kind==='game'?'/tools/games/':'/tools/journal/')) throw new BadRequestException('canonical باید صفحهٔ معتبر همین بخش در onito.ir باشد.'); }
  if (body.status === 'scheduled' && (!body.publishAt || Date.parse(body.publishAt) <= Date.now())) throw new BadRequestException('زمان انتشار آینده را وارد کنید.');
  if (publishing && (!data.title || (kind === 'game' ? !(data as any).description[0]?.trim() : !(data as any).excerpt?.trim() || !(data as any).sections.some((s:any)=>s.paragraphs.some((p:string)=>p.trim()))))) throw new BadRequestException('متن انتشار را کامل کنید.');
  return this.operation(u,body.requestId,{ kind,id,body },async tx => {
   // Also serialize slug claims across articles and redirects.
   await tx.$queryRaw`SELECT pg_advisory_xact_lock(7291026)::text`;
   await tx.$queryRaw`SELECT id FROM community_documents WHERE id=${id}::uuid FOR UPDATE`;
   const old = await tx.communityDocument.findUnique({ where: { id } });
   if (old && old.kind !== kind) throw new BadRequestException('نوع محتوا تغییر نمی‌کند.');
   if (old?.status === 'scheduled' && !permits(u,permission(kind,'publish'))) throw new ForbiddenException('برای تغییر مطلب زمان‌بندی‌شده، ابتدا مسئول انتشار باید زمان‌بندی را لغو کند.');
   if ((old?.revision ?? 0) !== body.revision) throw new ConflictException('نسخهٔ دیگری ذخیره شده است؛ دوباره دریافت کنید.');
   if (kind === 'game' && old && old.slug !== data.slug) throw new BadRequestException('شناسهٔ پایدار بازی در موسیقی، شلف و جلسه‌ها استفاده می‌شود و قابل تغییر نیست.');
   const alias = await tx.communityRedirect.findUnique({ where: { kind_slug: { kind, slug: data.slug } } });
   if (alias && alias.documentId !== id) throw new ConflictException('این آدرس متعلق به محتوای دیگری است.');
   if (kind === 'article') {
    for (const gameSlug of ((data as any).relatedGames || []) as string[]) if (!await tx.communityDocument.findUnique({ where: { kind_slug: { kind: 'game', slug: gameSlug } } })) throw new BadRequestException(`بازی مرتبط موجود نیست: ${gameSlug}`);
   }
   const now = new Date(), revision = body.revision+1;
   if (old && old.slug !== data.slug) await tx.communityRedirect.upsert({ where: { kind_slug: { kind, slug: old.slug } }, create: { kind, slug: old.slug, documentId: id }, update: { documentId: id } });
   const fields = { slug: data.slug, status: body.status, revision, data: json(data), publishAt: body.status === 'scheduled' ? new Date(body.publishAt!) : null, updatedAt: now,
    ...(body.status === 'published' ? { publishedData: json(data) } : body.status === 'archived' ? { publishedData: Prisma.DbNull } : {}) };
   const row = old ? await tx.communityDocument.update({ where: { id }, data: fields }) : await tx.communityDocument.create({ data: { id,kind,...fields } });
   await tx.communityRevision.create({ data: { documentId: id, revision, actorId: u.id, status: body.status, data: json(data) } });
   await this.audit(tx,u,`${kind}.save`,`community_${kind}`,id,{ revision, status: body.status, slug: data.slug }); return row;
  });
 }
 async removeGame(id: string, input: unknown, user: AuthUser) {
  this.require(user, 'community.games.write');
  const body = this.parsed(gameRemovalSchema, input);
  return this.operation(user, body.requestId, { action: 'game.remove', id, revision: body.revision }, async tx => {
   await tx.$queryRaw`SELECT pg_advisory_xact_lock(7291026)::text`;
   const game = await this.lockGameForRemoval(tx, id, body.revision);
   if (!game) throw new NotFoundException('بازی پیدا نشد.');
   return { status: await this.applyGameRemoval(tx, game, user) };
  });
 }

 async removeGames(input: unknown, user: AuthUser) {
  this.require(user, 'community.games.write');
  const { requestId, games } = this.parsed(gamesRemovalSchema, input);
  const selection = [...games].sort((a, b) => a.id.localeCompare(b.id));
  return this.operation(user, requestId, { action: 'games.remove', games: selection }, async tx => {
   await tx.$queryRaw`SELECT pg_advisory_xact_lock(7291026)::text`;
   const result = [];
   for (const { id, revision } of selection) {
    const game = await this.lockGameForRemoval(tx, id, revision);
    if (!game) throw new ConflictException('یکی از بازی‌های انتخاب‌شده دیگر در بانک بازی‌ها نیست. دوباره انتخاب کنید.');
    result.push({ id, status: await this.applyGameRemoval(tx, game, user) });
   }
   return { games: result };
  }, 25000);
 }

 private async lockGameForRemoval(tx: Tx, id: string, revision: number) {
  await tx.$queryRaw`SELECT id FROM community_documents WHERE id=${id}::uuid FOR UPDATE`;
  const game = await tx.communityDocument.findUnique({ where: { id } });
  if (!game || game.kind !== 'game') return null;
  if (game.revision !== revision) {
   const title = (game.data as { title?: string }).title ?? game.slug;
   throw new ConflictException(`«${title}» تغییر کرده است. پس از تازه‌سازی فهرست دوباره انتخاب کنید.`);
  }
  return game;
 }

 private async hasRemovalDependencies(tx: Tx, id: string, slug: string) {
   const dependencies = await Promise.all([
    tx.communityRevision.findFirst({ where: { documentId: id, status: { in: ['published', 'scheduled'] } }, select: { revision: true } }),
    tx.communityEdition.findFirst({ where: { gameId: id }, select: { id: true } }),
    tx.communityGameProduct.findFirst({ where: { gameId: id }, select: { productId: true } }),
    tx.communityRedirect.findFirst({ where: { documentId: id }, select: { slug: true } }),
    tx.communityDocument.findFirst({ where: { kind: 'article', OR: [
     { data: { path: ['relatedGames'], array_contains: [slug] } },
     { publishedData: { path: ['relatedGames'], array_contains: [slug] } },
    ] }, select: { id: true } }),
    tx.gameRoom.findFirst({ where: { gameSlug: slug }, select: { id: true } }),
    tx.musicTrack.findFirst({ where: { gameSlug: slug }, select: { id: true } }),
    tx.communityScoringBinding.findUnique({ where: { gameSlug: slug }, select: { gameSlug: true } }),
    tx.toolsRecord.findFirst({ where: { collection: 'shelf', deleted: false, data: { path: ['gameSlug'], equals: slug } }, select: { key: true } }),
   ]);
   return dependencies.some(Boolean);
 }

 private async applyGameRemoval(tx: Tx, game: CommunityDocument, user: AuthUser) {
   const { id, slug } = game;
   const archive = game.publishedData !== null || ['published', 'scheduled', 'archived'].includes(game.status)
    || await this.hasRemovalDependencies(tx, id, slug);
   const status = archive ? 'archived' : 'deleted';
   if (archive) {
    this.require(user, 'community.games.publish');
    if (game.status === 'archived') return status;
    const revision = game.revision + 1;
    await tx.communityDocument.update({ where: { id }, data: {
     status, revision, publishedData: Prisma.DbNull, publishAt: null,
    } });
    await tx.communityRevision.create({ data: {
     documentId: id, revision, actorId: user.id, status, data: json(game.data),
    } });
   } else {
    await tx.communityRevision.deleteMany({ where: { documentId: id } });
    await tx.communityDocument.delete({ where: { id } });
   }
   await this.audit(tx, user, 'game.remove', 'community_game', id, { slug, revision: game.revision, status });
   return status;
 }
 async importGames(input: unknown, user: AuthUser) {
  this.require(user, 'community.games.write');
  const body = this.parsed(gameImportSchema, input);
  return this.operation(user, body.requestId, body, async tx => {
   await tx.$queryRaw`SELECT pg_advisory_xact_lock(7291026)::text`;
   const catalog = (await tx.communityDocument.findMany({ where: { kind: 'game' },
    select: { id: true, slug: true, status: true, data: true },
   })).map(({ data, ...row }) => ({ ...row, bggId: (data as { bggId?: number | null }).bggId }));
   const bySlug = new Map(catalog.map(row => [row.slug, row]));
   const byBggId = new Map(catalog.flatMap(row => row.bggId ? [[row.bggId, row] as const] : []));
   const skipped: { slug: string; reason: 'slug' | 'bggId' }[] = [];
   const restorations: { id: string; data: Prisma.InputJsonValue }[] = [];
   const drafts = body.games.flatMap(({ editions = [], ...game }) => {
    const slugMatch = bySlug.get(game.slug);
    const bggMatch = game.bggId ? byBggId.get(game.bggId) : undefined;
    const match = slugMatch ?? bggMatch;
    const slugConflict = slugMatch && (slugMatch.status !== 'archived' ||
     (game.bggId != null && slugMatch.bggId != null && game.bggId !== slugMatch.bggId));
    const bggConflict = bggMatch && (bggMatch.status !== 'archived' || (slugMatch && bggMatch.id !== slugMatch.id));
    const reason = slugConflict ? 'slug' : bggConflict ? 'bggId' : null;
    if (reason) {
     skipped.push({ slug: game.slug, reason });
     return [];
    }
    const entry = { id: match?.id ?? randomUUID(), slug: match?.slug ?? game.slug, status: 'draft', bggId: game.bggId ?? match?.bggId };
    bySlug.set(game.slug, entry);
    bySlug.set(entry.slug, entry);
    if (entry.bggId) byBggId.set(entry.bggId, entry);
    if (match) {
     restorations.push({ id: match.id, data: json({ ...game, slug: entry.slug, bggId: entry.bggId }) });
     return [];
    }
    return [{ document: { id: entry.id, kind: 'game', slug: game.slug, status: 'draft', data: json(game) }, editions }];
   });
   const restoredRevisions: Prisma.CommunityRevisionCreateManyInput[] = [];
   for (const { id, data } of restorations) {
    const { revision } = await tx.communityDocument.update({ where: { id }, data: {
     status: 'draft', data, revision: { increment: 1 }, publishedData: Prisma.DbNull, publishAt: null,
    }, select: { revision: true } });
    restoredRevisions.push({ documentId: id, actorId: user.id, revision, status: 'draft', data });
   }
   if (restoredRevisions.length) await tx.communityRevision.createMany({ data: restoredRevisions });
   const unresolvedProducts: { slug: string; edition: string; productSlug: string }[] = [];
   if (drafts.length) {
    const productSlugs = [...new Set(drafts.flatMap(({ editions }) => editions.flatMap(e => e.onitoProductSlug ?? [])))];
    const products = productSlugs.length ? await tx.product.findMany({
     where: { slug: { in: productSlugs }, status: 'active', publisher: { status: 'active' } },
     select: { id: true, slug: true },
    }) : [];
    const productIds = new Map(products.map(product => [product.slug, product.id]));
    const editionRows: Prisma.CommunityEditionCreateManyInput[] = [];
    const productLinks: Prisma.CommunityGameProductCreateManyInput[] = [];
    const revisions = drafts.map(({ document, editions }) => {
     const usedProducts = new Set<string>();
     const links: { productId: string; editionId: string }[] = [];
     const records = editions.map(({ onitoProductSlug, year, ...details }) => {
      const edition = { ...details, id: randomUUID(), publisherId: null, year: year ?? null };
      editionRows.push({ ...edition, gameId: document.id });
      if (onitoProductSlug) {
       const productId = productIds.get(onitoProductSlug);
       if (productId && !usedProducts.has(productId)) {
        usedProducts.add(productId);
        const link = { productId, editionId: edition.id };
        links.push(link);
        productLinks.push({ ...link, gameId: document.id });
       } else {
        unresolvedProducts.push({ slug: document.slug, edition: edition.name, productSlug: onitoProductSlug });
       }
      }
      return edition;
     });
     return { documentId: document.id, actorId: user.id, revision: 1, status: document.status,
      data: records.length ? json({ content: document.data, editions: records, products: links }) : document.data };
    });
    await tx.communityDocument.createMany({ data: drafts.map(({ document }) => document) });
    if (editionRows.length) await tx.communityEdition.createMany({ data: editionRows });
    if (productLinks.length) await tx.communityGameProduct.createMany({ data: productLinks });
    await tx.communityRevision.createMany({ data: revisions });
   }
   const restored = restorations.length;
   if (drafts.length || restored) {
    await this.audit(tx, user, 'games.import', 'community_game', null, { created: drafts.length, restored, skipped: skipped.length });
   }
   return { created: drafts.length, restored, skipped, ...(unresolvedProducts.length ? { unresolvedProducts } : {}) };
  });
 }
 async links(id: string, input: unknown, u: AuthUser) {
  this.require(u,'community.games.write'); const body = this.parsed(linksSchema,input);
  return this.operation(u,body.requestId,{id,body},async tx => {
   await tx.$queryRaw`SELECT id FROM community_documents WHERE id=${id}::uuid FOR UPDATE`;
   const game = await tx.communityDocument.findUnique({ where: { id } }); if (!game || game.kind !== 'game') throw new NotFoundException('بازی پیدا نشد.');
   if (game.revision !== body.revision) throw new ConflictException('نسخهٔ بازی تغییر کرده است.');
   if (new Set(body.editions.map(e => e.id)).size !== body.editions.length || new Set(body.products.map(e => e.productId)).size !== body.products.length) throw new BadRequestException('شناسهٔ تکراری است.');
   for (const e of body.editions) {
    const other = await tx.communityEdition.findUnique({ where: { id: e.id } }); if (other && other.gameId !== id) throw new BadRequestException('نسخه متعلق به بازی دیگری است.');
    if (e.publisherId && !await tx.publisher.findUnique({ where: { id: e.publisherId } })) throw new BadRequestException('ناشر موجود نیست.');
   }
   for (const p of body.products) {
    if (!await tx.product.findUnique({ where: { id: p.productId } }) || p.editionId && !body.editions.some(e => e.id === p.editionId)) throw new BadRequestException('محصول یا ارتباط نسخه معتبر نیست.');
   }
   await tx.communityGameProduct.deleteMany({ where: { gameId: id } });
   await tx.communityEdition.updateMany({ where: { gameId: id, removedAt: null, id: { notIn: body.editions.map(e => e.id) } },
    data: { removedAt: new Date() } });
   for (const e of body.editions) await tx.communityEdition.upsert({ where: { id: e.id }, create: { ...e,gameId: id }, update: { ...e, removedAt: null } });
   if (body.products.length) await tx.communityGameProduct.createMany({ data: body.products.map(p => ({...p,gameId:id})) });
   const result = await tx.communityDocument.update({ where: { id }, data: { revision: { increment: 1 } } });
   await tx.communityRevision.create({ data: { documentId: id,revision:result.revision,actorId:u.id,status:game.status,data:json({content:game.data,editions:body.editions,products:body.products}) } });
   await this.audit(tx,u,'game.links','community_game',id,{ revision: result.revision }); return result;
  });
 }
 async history(kind: string,id: string,u: AuthUser) { await this.document(kind,id,u); return this.db.communityRevision.findMany({where:{documentId:id},orderBy:{revision:'desc'},take:50}); }
 async releaseDue() {
  // Scheduled snapshot is frozen: editing a scheduled document requires another explicit save.
  await this.db.$executeRaw`
   WITH released AS (
    UPDATE community_documents d
    SET published_data=d.data, status='published', revision=d.revision+1, updated_at=now()
    FROM community_revisions scheduled
    WHERE d.status='scheduled' AND d.publish_at <= now()
      AND scheduled.document_id=d.id AND scheduled.revision=d.revision
    RETURNING d.id, d.data, d.revision, scheduled.actor_id
   )
   INSERT INTO community_revisions (document_id, revision, actor_id, data, status)
   SELECT id, revision, actor_id, data, 'published' FROM released
  `;
 }
 async publicList(kind: string) {
  this.kind(kind); await this.releaseDue();
  const rows = await this.db.communityDocument.findMany({ where: { kind, NOT: { publishedData: { equals: Prisma.DbNull } }, status: { not: 'archived' } }, orderBy: { createdAt: 'asc' } });
  return rows.filter(r => r.publishedData !== null).map(r => ({ ...(r.publishedData as object), id:r.id }));
 }
 async publicFeed(kind: string) {
  const data = await this.publicList(kind);
  if (data.length) return { data, activated: true };
  // An empty published feed stays authoritative after editors archive its last item.
  const [history] = await this.db.$queryRaw<{ activated: boolean }[]>`
   SELECT EXISTS (
    SELECT 1 FROM community_revisions r
    JOIN community_documents d ON d.id = r.document_id
    WHERE d.kind = ${kind} AND r.status = 'published'
   ) AS activated
  `;
  return { data, activated: history.activated };
 }
 async publicOne(kind:string, value:string) {
  const rows = await this.publicList(kind); const direct = rows.find((r:any) => r.slug === value); if (direct) return {data:direct};
  const alias = await this.db.communityRedirect.findUnique({where:{kind_slug:{kind,slug:value}}});
  const target = alias && rows.find((r:any) => r.id === alias.documentId); if (!target) throw new NotFoundException('محتوا پیدا نشد.'); return {redirect:(target as any).slug};
 }
 async publicProducts(slug:string){
  const game=(await this.publicList('game')).find((r:any)=>r.slug===slug);if(!game)throw new NotFoundException('بازی پیدا نشد.');
  return this.db.communityGameProduct.findMany({where:{gameId:game.id},select:{productId:true,editionId:true}});
 }
 private editionRatings(db: Pick<Tx, '$queryRaw'>, slug: string, userId?: string, editionId?: string) {
  return db.$queryRaw<EditionRating[]>`
   SELECT e.id, e.name, coalesce(e.producer_name, p.name_fa) AS "producerName", e.language, e.year,
    e.strengths, e.weaknesses, e.fixed_bugs AS "fixedBugs",
    round(avg(r.rating), 1)::double precision AS "averageRating",
    count(r.rating)::int AS "ratingCount",
    max(r.rating) FILTER (WHERE r.user_id = ${userId ?? null}::uuid)::int AS "myRating"
   FROM community_documents g
   JOIN community_editions e ON e.game_id = g.id AND e.removed_at IS NULL
   LEFT JOIN publishers p ON p.id = e.publisher_id
   LEFT JOIN community_edition_ratings r ON r.edition_id = e.id
   WHERE g.kind = 'game' AND g.slug = ${slug} AND g.status <> 'archived' AND g.published_data IS NOT NULL
   ${editionId ? Prisma.sql`AND e.id = ${editionId}::uuid` : Prisma.empty}
   GROUP BY e.id, p.name_fa
   ORDER BY coalesce(e.producer_name, p.name_fa, e.name), e.name, e.id
  `;
 }
 async publicEditions(slug: string, userId?: string) {
  await this.releaseDue();
  return this.editionRatings(this.db, slug, userId);
 }
 async publicEdition(slug: string, editionId: string, userId?: string) {
  await this.releaseDue();
  const [edition] = await this.editionRatings(this.db, slug, userId, editionId);
  if (!edition) throw new NotFoundException('نسخهٔ بازی پیدا نشد.');
  return edition;
 }
 private async lockPublicEdition(tx: Tx, slug: string, editionId: string) {
   // Take the game lock first, matching the order used by the edition editor.
   const [game] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM community_documents
    WHERE kind = 'game' AND slug = ${slug} AND status <> 'archived' AND published_data IS NOT NULL
    FOR SHARE
   `;
   if (!game) throw new NotFoundException('بازی پیدا نشد.');
   const [edition] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM community_editions
    WHERE id = ${editionId}::uuid AND game_id = ${game.id}::uuid AND removed_at IS NULL
    FOR UPDATE
   `;
   if (!edition) throw new NotFoundException('نسخهٔ بازی پیدا نشد.');
   return edition.id;
 }
 async rateEdition(slug: string, editionId: string, userId: string, rating: number) {
  await this.releaseDue();
  return this.db.$transaction(async tx => {
   const id = await this.lockPublicEdition(tx, slug, editionId);
   await tx.$executeRaw`
    INSERT INTO community_edition_ratings (edition_id, user_id, rating)
    VALUES (${id}::uuid, ${userId}::uuid, ${rating}::smallint)
    ON CONFLICT (edition_id, user_id) DO UPDATE
    SET rating = EXCLUDED.rating, updated_at = now()
    WHERE community_edition_ratings.rating <> EXCLUDED.rating
   `;
   const [updated] = await this.editionRatings(tx, slug, userId, editionId);
   return updated;
  });
 }
 private async reviewAuthors(rows: { userId: string }[]) {
  const users = await this.db.user.findMany({
   where: { id: { in: rows.map(row => row.userId) } },
   select: { id: true, displayName: true },
  });
  return new Map(users.map(user => [user.id, user.displayName]));
 }
 async publicEditionReviews(slug: string, editionId: string, page: number, userId?: string) {
  const { id } = await this.publicEdition(slug, editionId);
  const where = { editionId: id, status: 'approved' };
  const [rows, total, mine] = await Promise.all([
   this.db.communityEditionReview.findMany({
    where, select: { ...reviewContent, userId: true }, orderBy: [{ updatedAt: 'desc' }, { userId: 'asc' }],
    skip: (page - 1) * reviewPageSize, take: reviewPageSize,
   }),
   this.db.communityEditionReview.count({ where }),
   userId ? this.db.communityEditionReview.findUnique({
    where: { editionId_userId: { editionId: id, userId } }, select: { body: true, images: true, status: true },
   }) : null,
  ]);
  const authors = await this.reviewAuthors(rows);
  return {
   reviews: rows.map(({ userId, ...row }) => ({ ...row, author: authors.get(userId) || 'بازیکن اونیتو' })),
   totalPages: Math.ceil(total / reviewPageSize), mine,
  };
 }
 async saveEditionReview(slug: string, editionId: string, userId: string, body: { body: string; images: string[] }) {
  await this.publicEdition(slug, editionId);
  const images = await Promise.all(body.images.map(async image => {
   try {
    const input = Buffer.from(image.slice('data:image/webp;base64,'.length), 'base64');
    const bitmap = sharp(input, { limitInputPixels: 1440000 });
    const metadata = await bitmap.metadata();
    if (metadata.format !== 'webp' || (metadata.pages ?? 1) > 1) throw Error('Invalid WebP');
    // Decode before storing the browser-compressed image to reject corrupt or mislabeled files.
    await bitmap.raw().toBuffer();
    return image;
   } catch {
    throw new BadRequestException('یکی از تصاویر نقد معتبر نیست.');
   }
  }));
  return this.db.$transaction(async tx => {
   const id = await this.lockPublicEdition(tx, slug, editionId);
   const key = { editionId: id, userId };
   const where = { editionId_userId: key };
   const select = { body: true, images: true, status: true } as const;
   const existing = await tx.communityEditionReview.findUnique({ where, select });
   if (existing?.body === body.body && JSON.stringify(existing.images) === JSON.stringify(images)) return existing;
   return tx.communityEditionReview.upsert({
    where, select, create: { ...key, body: body.body, images },
    update: { body: body.body, images, status: 'pending', revision: { increment: 1 } },
   });
  });
 }
 async editionReviewsForModeration(gameId: string, page: number, status: string) {
  const editions = await this.db.communityEdition.findMany({
   where: { gameId, removedAt: null }, select: { id: true, name: true },
  });
  const names = new Map(editions.map(edition => [edition.id, edition.name]));
  const where = { editionId: { in: [...names.keys()] }, status };
  const [rows, total] = await this.db.$transaction([
   this.db.communityEditionReview.findMany({
    where, orderBy: [{ updatedAt: 'desc' }, { editionId: 'asc' }, { userId: 'asc' }],
    skip: (page - 1) * reviewPageSize, take: reviewPageSize,
   }),
   this.db.communityEditionReview.count({ where }),
  ]);
  const authors = await this.reviewAuthors(rows);
  return { data: rows.map(row => ({ ...row, editionName: names.get(row.editionId), author: authors.get(row.userId) || 'بازیکن اونیتو' })),
   total, page, totalPages: Math.ceil(total / reviewPageSize) };
 }
 async moderateEditionReview(gameId: string, editionId: string, userId: string, decision: { status: string; revision: number }, admin: AuthUser) {
  return this.db.$transaction(async tx => {
   const [edition] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM community_editions
    WHERE id = ${editionId}::uuid AND game_id = ${gameId}::uuid AND removed_at IS NULL
    FOR UPDATE
   `;
   if (!edition) throw new NotFoundException('نسخهٔ بازی پیدا نشد.');
   const result = await tx.communityEditionReview.updateMany({
    where: { editionId: edition.id, userId, revision: decision.revision },
    data: { status: decision.status, revision: { increment: 1 } },
   });
   if (!result.count) throw new ConflictException('نقد تغییر کرده است. فهرست را دوباره دریافت کنید.');
   await this.audit(tx, admin, 'edition.review.moderate', 'community_edition', edition.id, { userId, status: decision.status });
   return { status: decision.status };
  });
 }
 async redirect(slug:string){
  await this.releaseDue();const alias=await this.db.communityRedirect.findUnique({where:{kind_slug:{kind:'article',slug}}});
  if(!alias)return{slug:null};const target=await this.db.communityDocument.findUnique({where:{id:alias.documentId},select:{publishedData:true,status:true}});
  return{slug:target&&target.status!=='archived'?(target.publishedData as any)?.slug||null:null};
 }
 async music(query:unknown) {
  const q = this.parsed(querySchema,query); if (q.status && !['pending','approved','rejected'].includes(q.status)) throw new BadRequestException('وضعیت معتبر نیست.');
  const where: Prisma.MusicTrackWhereInput = { source:'catalog', ...(q.status ? {status:q.status}:{}), ...(q.gameSlug ? {gameSlug:q.gameSlug}:{}), ...(q.q ? { OR:[{title:{contains:q.q,mode:'insensitive'}},{credit:{contains:q.q,mode:'insensitive'}}]}:{}) };
  const [rows,total] = await this.db.$transaction([this.db.musicTrack.findMany({where,orderBy:[{createdAt:'asc'},{id:'asc'}],skip:(q.page-1)*20,take:20,select:{id:true,gameSlug:true,title:true,audioUrl:true,credit:true,note:true,duration:true,status:true,rejectionReason:true,updatedAt:true,file:{select:{size:true,mime:true}}}}),this.db.musicTrack.count({where})]);
  return {data:rows.map(({file,...r})=>({...r,uploaded:!!file})),total,page:q.page,totalPages:Math.ceil(total/20)};
 }
 async editMusic(id:string,input:unknown,u:AuthUser) {
  const body=this.parsed(musicEditSchema,input);
  return this.operation(u,body.requestId,{id,body},async tx=>{
   await tx.$queryRaw`SELECT id FROM music_tracks WHERE id=${id} FOR UPDATE`;
   const old=await tx.musicTrack.findUnique({where:{id}}); if(!old||old.source!=='catalog') throw new NotFoundException('قطعه پیدا نشد.');
   if(old.updatedAt.toISOString()!==body.updatedAt) throw new ConflictException('قطعه تغییر کرده است؛ دوباره دریافت کنید.');
   if(old.status==='approved'&&body.duration<=0) throw new BadRequestException('مدت واقعی الزامی است.');
   if(!await tx.communityDocument.findUnique({where:{kind_slug:{kind:'game',slug:body.gameSlug}}})) throw new BadRequestException('بازی موجود نیست.');
   const {requestId,updatedAt,...fields}=body;
   const result=await tx.musicTrack.update({where:{id},data:fields});
   await this.audit(tx,u,'music.edit','music_track',id,{title:result.title,gameSlug:result.gameSlug,duration:result.duration});return {id,updatedAt:result.updatedAt};
  });
 }
 async sessions(query:unknown) {
  const q=this.parsed(querySchema,query); if(q.status&&!['lobby','active','paused','finished'].includes(q.status)) throw new BadRequestException('وضعیت معتبر نیست.');
  const where:Prisma.GameRoomWhereInput={...(q.status?{state:{path:['phase'],equals:q.status}}:{}),...(q.gameSlug?{gameSlug:q.gameSlug}:{}),...(q.q?{id:/^[0-9a-f-]{36}$/i.test(q.q)?q.q:'00000000-0000-0000-0000-000000000000'}:{}),...(q.from||q.to?{createdAt:{...(q.from?{gte:new Date(q.from)}:{}),...(q.to?{lte:new Date(q.to)}:{})}}:{})};
  const [rows,total]=await this.db.$transaction([this.db.gameRoom.findMany({where,orderBy:[{createdAt:'desc'},{id:'asc'}],skip:(q.page-1)*20,take:20,select:{id:true,gameSlug:true,revision:true,createdAt:true,updatedAt:true,state:true,_count:{select:{members:true,commands:true}}}}),this.db.gameRoom.count({where})]);
  // Never spread state: no names, values, secrets, invite codes, results or undo.
  return {data:rows.map(r=>{const s=r.state as any;return{id:r.id,gameSlug:r.gameSlug,revision:r.revision,createdAt:r.createdAt,updatedAt:r.updatedAt,phase:s.phase,rules:s.rules,members:r._count.members,commands:r._count.commands};}),total,page:q.page,totalPages:Math.ceil(total/20)};
 }
 async support(id:string,input:unknown,u:AuthUser) {
  const body=this.parsed(supportSchema,input);return this.operation(u,body.requestId,{id,body},async tx=>{
   await tx.$queryRaw`SELECT id FROM game_rooms WHERE id=${id}::uuid FOR UPDATE`;
   const room=await tx.gameRoom.findUnique({where:{id}});if(!room)throw new NotFoundException('جلسه موجود نیست.');
   if(room.revision!==body.revision)throw new ConflictException('جلسه تغییر کرده است.');
   if((room.state as any).phase!=='lobby')throw new BadRequestException('فقط دعوت میز در انتظار را می‌توان بست.');
   await tx.gameRoom.update({where:{id},data:{inviteExpiresAt:new Date(0),revision:{increment:1}}});
   await this.audit(tx,u,'session.close_invite','game_room',id,{reason:body.reason,revision:room.revision+1});return{id,revision:room.revision+1};
  });
 }
 async scoring(){return{packs:SCORING_PACKS.map(p=>({id:p.id,version:p.version,players:p.players})),bindings:await this.db.communityScoringBinding.findMany()};}
 async bind(gameSlug:string,input:unknown,u:AuthUser){
  const body=this.parsed(bindingSchema,input);if(body.packId==='catan-base'&&gameSlug!=='catan')throw new BadRequestException('بستهٔ کتان فقط برای بازی کتان است.');
  return this.operation(u,body.requestId,{gameSlug,body},async tx=>{
   await tx.$queryRaw`SELECT pg_advisory_xact_lock(7291027)::text`;
   if(!await tx.communityDocument.findUnique({where:{kind_slug:{kind:'game',slug:gameSlug}}}))throw new BadRequestException('بازی موجود نیست.');
   const old=await tx.communityScoringBinding.findUnique({where:{gameSlug}});if((old?.revision??0)!==body.revision)throw new ConflictException('اتصال تغییر کرده است.');
   const fields={packId:body.packId,version:body.version,enabled:body.enabled,revision:body.revision+1};
   const result=await tx.communityScoringBinding.upsert({where:{gameSlug},create:{gameSlug,...fields},update:fields});
   await this.audit(tx,u,'scoring.bind','community_scoring',null,{gameSlug,...fields});return result;
  });
 }
 async shelf(){const [entries,accounts]=await Promise.all([this.db.toolsRecord.count({where:{collection:'shelf',deleted:false}}),this.db.toolsAccount.count()]);return{entries,accounts,syncErrors:null};}
 async auditList(query:unknown){
  const q=this.parsed(querySchema,query),where:Prisma.AuditLogWhereInput={OR:[{action:{startsWith:'community.'}},{action:'music.moderate'}]};
  const [data,total]=await this.db.$transaction([this.db.auditLog.findMany({where,orderBy:[{createdAt:'desc'},{id:'asc'}],skip:(q.page-1)*20,take:20,select:{id:true,action:true,entityKind:true,entityId:true,createdAt:true,user:{select:{displayName:true}}}}),this.db.auditLog.count({where})]);return{data,total,page:q.page,totalPages:Math.ceil(total/20)};
 }
}
