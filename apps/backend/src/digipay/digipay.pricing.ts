import { z } from 'zod';

export const digipaySettingsSchema = z.object({
  enabled: z.boolean().default(false),
  priceIncreasePercent: z.number().min(0).max(100).multipleOf(0.01).default(0),
});
export function digipayFee(goods: bigint, discount: bigint, percent: number): bigint {
  return ((goods > discount ? goods - discount : 0n) * BigInt(Math.round(percent * 100)) + 5000n) / 10000n;
}
