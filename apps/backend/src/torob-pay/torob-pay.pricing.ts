import { z } from 'zod';

export const torobPaySettingsSchema = z.object({
  enabled: z.boolean().default(false),
  priceIncreasePercent: z.number().min(0).max(100).multipleOf(0.01).default(0),
});

/** Increase applies to discounted goods, including add-ons; shipping is excluded. */
export function torobPayFee(goods: bigint, discount: bigint, percent: number): bigint {
  const base = goods > discount ? goods - discount : 0n;
  return (base * BigInt(Math.round(percent * 100)) + 5000n) / 10000n;
}
