import type { BoardGame, CartItem, KickstarterCampaign } from '../types';
import type { PublicPaymentPlan } from './payment-plans';

/** Re-entry guard for persisted carts: never transfer against an obsolete offer.
 * Final prices, stock and permissions are still re-resolved by the orders API.
 */
export function validateConnectedCart(items: CartItem[], games: BoardGame[], campaigns: KickstarterCampaign[], plans: PublicPaymentPlan[]): { ok: boolean; invalidItemId?: string } {
  for (const item of items) {
    const campaign = campaigns.find(c => c.id === item.campaignId);
    const game = games.find(g => g.id === item.gameId) ?? campaign?.game;
    const tier = item.tierId ? campaign?.tiers?.find(t => t.id === item.tierId) : undefined;
    const edition = item.editionId ? game?.editions.find(e => e.id === item.editionId) : undefined;
    const currentPrice = tier ? tier.priceToman : game ? game.priceToman + (edition?.priceModifierToman || 0) : undefined;
    const installment = (item.installmentPlan?.installmentCount ?? 1) > 1;
    const planId = item.selectedInstallmentPlanId || item.installmentPlan?.id;
    const plan = plans.find(p => p.id === planId);
    const invalid = !Number.isInteger(item.quantity) || item.quantity < 1 || !game || game.productType === 'out_of_stock'
      || (!item.isKickstarter && (game.isComingSoon || !game.inStock))
      || (item.isKickstarter && (!campaign || campaign.status !== 'active' || (campaign.productId || campaign.game?.id || campaign.gameId) !== item.gameId))
      || (item.tierId && !tier)
      // Match the catalog edition before the server resolves its authoritative price.
      || (item.editionId && (!edition || !edition.inStock || item.isKickstarter || !!item.tierId))
      || currentPrice === undefined || currentPrice < 0 || !Number.isSafeInteger(currentPrice) || currentPrice !== item.unitPriceToman
      || (installment && (!plan || plan.installmentCount !== item.installmentPlan?.installmentCount || (Array.isArray(game.paymentPlanIds) && !game.paymentPlanIds.includes(plan.id))));
    if (invalid) return { ok: false, invalidItemId: item.id };
  }
  return { ok: true };
}
