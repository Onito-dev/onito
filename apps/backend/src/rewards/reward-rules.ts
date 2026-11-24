import { BadRequestException } from '@nestjs/common';
import { rewardActivityKinds, type RewardCriterion, type RewardDiscount } from '@onito/shared-types';
import { z } from 'zod';

export const rewardCriteriaSchema = z.array(z.object({
  kind: z.enum(rewardActivityKinds),
  target: z.number().int().min(1).max(1000),
}).strict()).min(1).max(rewardActivityKinds.length).refine(
  criteria => new Set(criteria.map(item => item.kind)).size === criteria.length,
  'هر فعالیت را فقط یک بار انتخاب کنید.',
);

const money = z.number().int().min(1).max(999_999_999_999);
const discountSchema = z.object({
  kind: z.enum(['percentage', 'fixed']),
  value: z.number().int().min(1).max(9_999_999_999),
  minPurchaseToman: money.nullable(),
  maxDiscountToman: money.nullable(),
}).strict().refine(discount => discount.kind === 'percentage'
  ? discount.value <= 100
  : discount.maxDiscountToman === null,
'درصد تخفیف باید بین ۱ و ۱۰۰ باشد. سقف تخفیف فقط برای تخفیف درصدی است.');

export const rewardInputSchema = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(800),
  publisherId: z.string().uuid().nullish(),
  criteria: rewardCriteriaSchema,
  discount: discountSchema.nullable(),
  reportEnabled: z.boolean(),
  active: z.boolean(),
  startsAt: z.string().datetime().nullable(),
  endsAt: z.string().datetime().nullable(),
}).strict().refine(input => !input.startsAt || !input.endsAt ||
  Date.parse(input.startsAt) < Date.parse(input.endsAt), 'زمان پایان باید بعد از شروع باشد.');

export type RewardRuleInput = z.infer<typeof rewardInputSchema>;

export function parseReward(body: unknown): RewardRuleInput {
  const parsed = rewardInputSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues.find(item => item.code === 'custom');
    throw new BadRequestException(issue?.message ?? 'عنوان، شرط‌ها، زمان و مبلغ جایزه را بررسی کنید.');
  }
  return parsed.data;
}

export type RewardRule = {
  publisherId: string | null;
  criteria: unknown;
  discount: unknown;
  active: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
};

export function rewardAvailable(rule: RewardRule, now: Date) {
  return rule.active && (!rule.startsAt || rule.startsAt <= now) && (!rule.endsAt || rule.endsAt > now);
}

export function progressFor(rule: RewardRule, count: (publisherId: string | null, kind: RewardCriterion['kind']) => number) {
  return rewardCriteriaSchema.parse(rule.criteria).map(item => ({ ...item, count: count(rule.publisherId, item.kind) }));
}

export function earnedReward(progress: ReturnType<typeof progressFor>) {
  return progress.every(item => item.count >= item.target);
}

export function rewardDiscount(rule: RewardRule): RewardDiscount | null {
  return discountSchema.nullable().parse(rule.discount);
}
