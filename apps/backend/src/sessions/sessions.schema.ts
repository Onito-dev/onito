import { z } from 'zod';
const seatId = z.string().regex(/^[a-z0-9-]{1,60}$/i);
export const createSchema = z.object({
  accountId: z.string().uuid(),
  id: z.string().uuid(), title: z.string().trim().min(1).max(100), gameSlug: z.string().regex(/^[a-z0-9-]{1,80}$/).nullable(),
  rules: z.enum(['generic', 'catan-base']), lowerWins: z.boolean().default(false),
  fields: z.array(z.object({ id: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/), label: z.string().trim().min(1).max(40) }).strict()).min(1).max(8),
  seats: z.array(z.object({ id: seatId, name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[a-f0-9]{6}$/i) }).strict()).min(1).max(12),
  shelfId: z.string().max(180).nullable().default(null),
}).strict();
const simple = z.enum(['start', 'pause', 'resume', 'next', 'undo', 'invite']);
export const actionSchema = z.union([
  z.object({ type: simple }).strict(),
  z.object({ type: z.literal('field'), seatId, field: z.string().max(31), value: z.number().int().min(-999999).max(999999) }).strict(),
  z.object({ type: z.literal('secret'), seatId, value: z.number().int().min(0).max(5) }).strict(),
  z.object({ type: z.literal('upgrade'), seatId }).strict(),
  z.object({ type: z.literal('finish'), winner: seatId.optional() }).strict(),
  z.object({ type: z.literal('permission'), value: z.boolean() }).strict(),
  z.object({ type: z.literal('admit'), userId: z.string().uuid(), seatId }).strict(),
  z.object({ type: z.literal('reject'), userId: z.string().uuid() }).strict(),
  z.object({ type: z.literal('shelf'), shelfId: z.string().max(180).nullable() }).strict(),
]);
export const commandSchema = z.object({ accountId: z.string().uuid(), requestId: z.string().uuid(), revision: z.number().int().min(0).max(2147483647), action: actionSchema }).strict();
export const joinSchema = z.object({ accountId: z.string().uuid(), code: z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{10}$/) }).strict();
export type CreateBody = z.infer<typeof createSchema>;
export type CommandBody = z.infer<typeof commandSchema>;
