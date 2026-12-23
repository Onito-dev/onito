import { z } from 'zod';
const text = (max = 300) => z.string().trim().max(max);
export const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
const url = z.string().url().max(2048).refine(v => {try{const parsed=new URL(v);return parsed.protocol==='https:'&&!parsed.username&&!parsed.password;}catch{return false;}}, 'پیوند HTTPS معتبر وارد کنید.');
const image = z.string().max(2048).refine(v =>
 /^\/images\/[a-zA-Z0-9/_.-]+$/.test(v) && !v.includes('..') ||
 /^https:\/\/api\.onito\.ir\/api\/v1\/uploads\/\d{8}-[a-f0-9]{12}\.avif$/.test(v) ||
 /^https:\/\//.test(v) && url.safeParse(v).success && new URL(v).hostname === 'onito.ir');
const source = z.object({ label: text().min(1), url }).strict();
const gameCover = z.union([image,z.literal('')]);
const seo = z.object({ title: text(160), description: text(320), canonical: url.optional(), image: image.optional() }).strict().optional();
export const gameSchema = z.object({
 slug, bggId: z.number().int().positive().max(99999999).nullable().optional(), title: text().min(1), titleEn: text(), tagline: text(600),
 description: z.array(text(10000)).min(1).max(40), players: z.tuple([z.number().int().min(1).max(100), z.number().int().min(1).max(100)]).refine(v => v[0] <= v[1]),
 minutes: z.tuple([z.number().int().min(1).max(10080), z.number().int().min(1).max(10080)]).refine(v => v[0] <= v[1]),
 age: z.number().int().min(1).max(99), year: z.number().int().min(1000).max(2200), designer: text(600), artists: z.array(text()).max(30).default([]),
 difficulty: z.enum(['easy','medium','advanced']), categories: z.array(z.enum(['strategy','family','party','cooperative','two-player'])).max(5),
 mechanisms: z.array(text(100)).max(40), cover: gameCover.default(''), coverAlt: text(500).optional(), color: z.string().regex(/^#[a-f0-9]{6}$/i), bestFor: text(2000), considerations: text(3000),
 rules: z.object({ setup: text(6000), turn: text(6000), goal: text(6000) }).strict(), source, sources: z.array(source).max(30).default([]), images:z.array(z.object({url:image,alt:text(500).min(1)}).strict()).max(20).default([]), updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), seo,
}).strict();
export const articleSchema = z.object({
 slug, title: text().min(1), excerpt: text(2000), category: z.enum(['شروع بازی','راهنمای انتخاب','آموزش','فرهنگ بردگیم']), image, imagePosition: text(60).optional(), imageAlt: text(500).optional(),
 publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), minutes: z.number().int().min(1).max(1000),
 author: text().default('تحریریهٔ اونیتو'), sources: z.array(source).max(40).default([]), tags: z.array(text(80)).max(30).default([]), relatedGames: z.array(slug).max(100),
 sections: z.array(z.object({ title: text(500), paragraphs: z.array(text(16000)).max(100), bullets: z.array(text(2000)).max(100).optional() }).strict()).min(1).max(100), seo,
}).strict();
const nullableNumber = (min:number,max:number) => z.preprocess(v=>v===''?null:v,z.number().int().min(min).max(max).nullable());
export const gameDraftSchema=gameSchema.partial().extend({
 slug,title:text().min(1),age:nullableNumber(1,99).optional(),year:nullableNumber(1000,2200).optional(),
 players:z.tuple([nullableNumber(1,100),nullableNumber(1,100)]).optional(),minutes:z.tuple([nullableNumber(1,10080),nullableNumber(1,10080)]).optional(),
 source:z.object({label:text(),url:z.union([url,z.literal('')])}).strict().optional(),
});
export const articleDraftSchema=articleSchema.partial().extend({slug,title:text().min(1),image:z.union([image,z.literal('')]).optional(),minutes:nullableNumber(1,1000).optional()});
const editionNotes = z.array(text(400).min(1)).max(20).optional();
const editionDetails = z.object({ name: text().min(1), language: text(80).min(1),
 producerName: text(200).min(1).nullable().optional(), year: z.number().int().min(1000).max(2200).nullable(),
 strengths: editionNotes, weaknesses: editionNotes, fixedBugs: editionNotes }).strict();
const importedEdition = editionDetails.extend({
 year: editionDetails.shape.year.optional(),
 onitoProductSlug: text().min(1).optional(),
});
export const gameImportSchema = z.object({
 requestId: z.string().uuid(),
 games: z.array(gameDraftSchema.extend({ editions: z.array(importedEdition).optional() })).min(1).max(1000),
}).strict();
export const querySchema = z.object({
 page: z.coerce.number().int().min(1).max(100000).default(1), q: text(120).default(''), status: text(30).default(''), gameSlug: slug.optional(),
 from: z.string().datetime().optional(), to: z.string().datetime().optional(),
}).strict();
export const saveSchema = z.object({ requestId: z.string().uuid(), revision: z.number().int().min(0), data: z.unknown(), status: z.enum(['draft','review','scheduled','published','archived']), publishAt: z.string().datetime().nullable().optional() }).strict();
export const gameRemovalSchema = z.object({ requestId: z.string().uuid(), revision: z.number().int().min(1) }).strict();
export const gamesRemovalSchema = z.object({
 requestId: z.string().uuid(),
 games: z.array(z.object({ id: z.string().uuid().toLowerCase(), revision: gameRemovalSchema.shape.revision }).strict()).min(1).max(20),
}).strict().refine(({ games }) => new Set(games.map(game => game.id)).size === games.length);
export const editionSchema = editionDetails.extend({ id: z.string().uuid(), publisherId: z.string().uuid().nullable() });
export const editionRatingSchema = z.object({ rating: z.number().int().min(1).max(5) }).strict();
const reviewPage = z.coerce.number().int().min(1).max(10000).default(1);
export const editionReviewQuery = z.object({ page: reviewPage }).strict();
export const editionReviewAdminQuery = editionReviewQuery.extend({ status: z.enum(['pending','approved','rejected']).default('pending') });
export const editionReviewSchema = z.object({
 body: text(4000).min(10),
 images: z.array(z.string().max(220000).regex(/^data:image\/webp;base64,[a-zA-Z0-9+/]+={0,2}$/)).max(3),
}).strict();
export const editionReviewDecision = z.object({
 status: z.enum(['approved','rejected']),
 revision: z.number().int().positive(),
}).strict();
export const linksSchema = z.object({ requestId: z.string().uuid(), revision: z.number().int().min(1), editions: z.array(editionSchema), products: z.array(z.object({ productId: z.string().uuid(), editionId: z.string().uuid().nullable() }).strict()) }).strict();
export const musicEditSchema = z.object({ requestId: z.string().uuid(), updatedAt: z.string().datetime(), title: text().min(1), credit: text(1000).nullable(), note: text(3000).nullable(), gameSlug: slug, duration: z.number().int().min(0).max(86400) }).strict();
export const supportSchema = z.object({ requestId: z.string().uuid(), revision: z.number().int().min(1), reason: text(1000).min(3) }).strict();
export const bindingSchema = z.object({ requestId: z.string().uuid(), revision: z.number().int().min(0), packId: z.enum(['generic','catan-base']), version: z.literal(1), enabled: z.boolean() }).strict();
