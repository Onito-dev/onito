import { z } from "zod";

const id = z.string().min(1).max(180).regex(/^[a-z0-9:_-]+$/i);
const slug = z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const timestamp = z.string().datetime({ offset: true });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);
const money = z.number().int().min(0).max(1e12).nullable();
const loan = z.object({ borrower: z.string().trim().min(1).max(100), lentAt: date, dueAt: date.nullable(), note: z.string().max(500) }).strict().refine(v => !v.dueAt || v.dueAt >= v.lentAt);
const loanHistory = z.object({ borrower: z.string().trim().min(1).max(100), lentAt: date, dueAt: date.nullable(), note: z.string().max(500), returnedAt: date }).strict().refine(v => v.returnedAt >= v.lentAt && (!v.dueAt || v.dueAt >= v.lentAt));
const play = z.object({ id, date, players: z.number().int().min(1).max(100).nullable(), minutes: z.number().int().min(1).max(10080).nullable(), note: z.string().max(500) }).strict();
export const shelfSchema = z.object({
  id, gameSlug: slug.nullable(), title: z.string().trim().min(1).max(160), titleEn: z.string().max(160),
  status: z.enum(["owned", "wishlist", "trade", "previously-owned"]),
  edition: z.string().max(120), language: z.string().max(60), publisher: z.string().max(120),
  condition: z.enum(["unspecified", "sealed", "excellent", "good", "worn", "incomplete"]),
  location: z.string().max(100), tags: z.array(z.string().trim().min(1).max(35)).max(10), sleeved: z.boolean(), missingParts: z.string().max(1000),
  acquiredAt: date.nullable(), purchasePrice: money, estimatedValue: money, purchaseSource: z.string().max(160), rating: z.number().int().min(1).max(10).nullable(), notes: z.string().max(3000),
  loan: loan.nullable(), loanHistory: z.array(loanHistory).max(1000), plays: z.array(play).max(1000), createdAt: timestamp, updatedAt: timestamp,
}).strict().refine(v => !v.loan || ["owned", "trade"].includes(v.status)).refine(v => new Set(v.plays.map(p => p.id)).size === v.plays.length);
const score = z.number().finite().min(-999999).max(999999);
const time = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const sessionSchema = z.object({
  version: z.literal(2), id, gameSlug: slug.nullable(),
  players: z.array(z.object({ id, name: z.string().max(40), color: z.string().regex(/^#[0-9a-f]{6}$/i), score }).strict()).max(20),
  scores: z.array(z.object({ id, playerId: id, previous: score, next: score, at: time }).strict()).max(200),
  rolls: z.array(z.object({ id, sides: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12), z.literal(20)]), values: z.array(z.number().int().min(1).max(20)).min(1).max(8), at: time }).strict().refine(v => v.values.every(n => n <= v.sides))).max(100),
  coins: z.array(z.object({ id, value: z.enum(["شیر", "خط"]), at: time }).strict()).max(100).default([]),
  random: z.object({ mode: z.enum(["first", "order", "number"]), selected: z.string().max(100), order: z.array(z.string().max(40)).max(20), min: z.string().max(20), max: z.string().max(20) }).strict().default({ mode: "first", selected: "", order: [], min: "1", max: "100" }),
  dice: z.object({ sides: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12), z.literal(20)]), count: z.number().int().min(1).max(8), sound: z.boolean().default(true) }).strict().default({ sides: 6, count: 3, sound: true }),
  timer: z.object({ duration: z.number().min(1).max(86400), remaining: z.number().min(0).max(86400), deadline: time.nullable(), running: z.boolean(), sound: z.boolean() }).strict().refine(v => !v.running || v.deadline !== null),
}).strict().refine(v => new Set(v.players.map(p => p.id)).size === v.players.length);
const unit = z.number().min(0).max(1);
function withoutRetiredMusicKeys(value: unknown, keys: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const result = { ...value } as Record<string, unknown>; for (const key of keys) delete result[key]; return result;
}
export const musicSchema = z.preprocess(value => withoutRetiredMusicKeys(value, ["ambience"]), z.object({
  gameSlug: slug, trackId: id.nullable(), queue: z.array(id).max(500), position: z.number().min(0).max(86400),
  volume: unit, muted: z.boolean(), repeat: z.enum(["off", "all", "one"]), shuffle: z.boolean(), favorites: z.array(id).max(500),
  visuals: z.boolean(), sleepUntil: time.nullable().default(null),
}).strict());
export const preferencesSchema = z.object({ theme: z.enum(["light", "dark"]), shelfView: z.enum(["shelf", "list"]) }).strict();
export const audioMetadataSchema = z.preprocess(value => withoutRetiredMusicKeys(value, ["phase"]), z.object({ id: id.regex(/^local:[0-9a-f-]{36}$/i), gameSlug: slug, title: z.string().trim().min(1).max(160), duration: z.number().positive().max(86400), source: z.literal("local") }).strict());
export const legacySchema = z.object({ shelf: z.array(shelfSchema).max(2000), session: sessionSchema.nullable(), music: musicSchema.nullable(), preferences: preferencesSchema, audio: z.array(audioMetadataSchema).max(100) }).strict();
export const syncSchema = z.object({
  accountId: z.string().uuid(), requestId: z.string().uuid(),
  mutations: z.array(z.object({ collection: z.enum(["shelf", "session", "music", "preferences", "audio", "legacy"]), key: id, baseVersion: z.number().int().min(0), data: z.unknown().nullable() }).strict()).min(1).max(100),
}).strict().superRefine((v, ctx) => {
  const keys = new Set<string>();
  for (const m of v.mutations) {
    const key = `${m.collection}/${m.key}`;
    if (keys.has(key)) ctx.addIssue({ code: "custom", message: "شناسهٔ تکراری در درخواست" });
    keys.add(key);
    if (!["shelf", "audio", "legacy"].includes(m.collection) && m.key !== "current") ctx.addIssue({ code: "custom", message: "شناسهٔ سند معتبر نیست" });
    if (m.collection === "legacy" && !/^migration:[a-f0-9]{64}$/.test(m.key)) ctx.addIssue({ code: "custom", message: "شناسهٔ انتقال معتبر نیست" });
    if (m.collection === "audio" && m.data !== null) ctx.addIssue({ code: "custom", message: "فایل را از مسیر بارگذاری ارسال کن" });
    if (m.data !== null) {
      const schema = { shelf: shelfSchema, session: sessionSchema, music: musicSchema, preferences: preferencesSchema, legacy: legacySchema }[m.collection as "shelf" | "session" | "music" | "preferences" | "legacy"];
      const result = schema?.safeParse(m.data);
      if (result?.success && ["music", "legacy"].includes(m.collection)) m.data = result.data;
      if (!result?.success || (m.collection === "shelf" && result.success && (result.data as { id: string }).id !== m.key)) ctx.addIssue({ code: "custom", message: "اطلاعات ابزار معتبر نیست" });
    }
  }
});
export type SyncBody = z.infer<typeof syncSchema>;
