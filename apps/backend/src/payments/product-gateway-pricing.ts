import type { Prisma } from '@prisma/client';
import { z } from 'zod';

export const gatewayQuoteSchema = z.object({
  goodsToman: z.number().int().nonnegative().max(1000000000),
  shippingToman: z.number().int().nonnegative().max(1000000000),
  discountToman: z.number().int().nonnegative().max(1000000000),
  items: z.array(z.object({
    productId: z.string().uuid(),
    baseToman: z.number().int().nonnegative().max(1000000000),
  })).min(1).optional(),
}).refine(body => body.discountToman <= body.goodsToman + body.shippingToman &&
  (!body.items || body.items.reduce((sum, item) => sum + item.baseToman, 0) === body.goodsToman));

export type GatewayQuoteItems = z.infer<typeof gatewayQuoteSchema>['items'];
type Gateway = 'torob_pay' | 'digipay';
type Policy = { enabled: boolean; priceIncreasePercent: number };

export const productGatewaySelect = {
  id: true, torobPayEnabled: true, torobPayFeePercent: true,
  digipayEnabled: true, digipayFeePercent: true,
} satisfies Prisma.ProductSelect;

type ProductGateways = Prisma.ProductGetPayload<{ select: typeof productGatewaySelect }>;

export function productGatewayPolicy(product: ProductGateways, gateway: Gateway, global: Policy): Policy {
  const isTorob = gateway === 'torob_pay';
  return {
    enabled: global.enabled && (isTorob ? product.torobPayEnabled : product.digipayEnabled),
    priceIncreasePercent: (isTorob ? product.torobPayFeePercent : product.digipayFeePercent) ?? global.priceIncreasePercent,
  };
}

export async function productGatewayFees(
  db: Prisma.TransactionClient, gateway: Gateway, policy: Policy,
  items: { productId: string; baseToman: bigint }[], discount: bigint, resolveLegacyCampaigns = false,
) {
  const ids = [...new Set(items.map(item => item.productId))];
  const products = await db.product.findMany({ where: { id: { in: ids }, status: 'active' }, select: productGatewaySelect });
  const byId = new Map(products.map(product => [product.id, product]));
  const missing = ids.filter(id => !byId.has(id));
  if (resolveLegacyCampaigns && missing.length) {
    const campaigns = await db.campaign.findMany({
      where: { id: { in: missing }, product: { status: 'active' } },
      select: { id: true, product: { select: productGatewaySelect } },
    });
    for (const campaign of campaigns) {
      if (campaign.product) byId.set(campaign.id, campaign.product);
    }
  }
  const policies = items.map(item => {
    const product = byId.get(item.productId);
    return product && productGatewayPolicy(product, gateway, policy);
  });
  if (policies.some(item => !item?.enabled)) return null;

  const goods = items.reduce((sum, item) => sum + item.baseToman, 0n);
  const netGoods = goods > discount ? goods - discount : 0n;
  const denominator = (goods || 1n) * 10000n;
  let weightedGoods = 0n;
  let total = 0n;
  // Spread the order discount proportionally across goods and round the fee
  // cumulatively, preserving the existing total when all rates are identical.
  const lines = items.map((item, index) => {
    weightedGoods += item.baseToman * BigInt(Math.round(policies[index]!.priceIncreasePercent * 100));
    const next = (weightedGoods * netGoods + denominator / 2n) / denominator;
    const fee = next - total;
    total = next;
    return fee;
  });
  return {
    lines, total,
    priceIncreasePercent: goods > 0n ? Number((weightedGoods + goods / 2n) / goods) / 100 : 0,
  };
}
