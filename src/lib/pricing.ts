import type { CartItem, InstallmentPlanConfig } from '../types';
import { calculateInstallmentBreakdown } from './utils';

/**
 * Cart money math, in ONE place.
 *
 * The backend prices an order line as `unitPrice × quantity + addonsTotal`
 * (see OrdersService.create) — the add-on set is charged once per line, not per
 * unit. The storefront used to compute `(unitPrice + addons) × quantity`, so a
 * cart with quantity > 1 and add-ons displayed (and financed) a different
 * number than the server would charge. These helpers reproduce the backend
 * formula and are shared by the drawer, checkout and the order payload.
 */

/** Add-ons belonging to ONE unit of a line. */
export function lineAddonsToman(item: CartItem): number {
  if (item.selectedAddons?.length) {
    return item.selectedAddons.reduce((sum, a) => sum + (a.priceToman || 0), 0);
  }
  return item.addonsTotalPriceToman || 0;
}

/** Mirrors the backend's `lineTotalToman`. */
export function lineBaseToman(item: CartItem): number {
  return item.unitPriceToman * item.quantity + lineAddonsToman(item);
}

export interface CartLine {
  item: CartItem;
  /** The resolved plan, or null for a cash line. */
  plan: InstallmentPlanConfig | null;
  baseToman: number;
  breakdown: ReturnType<typeof calculateInstallmentBreakdown>;
}

/** Build every line's totals with its resolved installment plan. */
export function buildCartLines(
  items: CartItem[],
  resolvePlan: (item: CartItem) => InstallmentPlanConfig | null,
): CartLine[] {
  return items.map((item) => {
    const plan = resolvePlan(item);
    const baseToman = lineBaseToman(item);
    return {
      item,
      plan,
      baseToman,
      breakdown: calculateInstallmentBreakdown(
        baseToman,
        plan ?? { installmentCount: 1, interestRatePercent: 0 },
      ),
    };
  });
}

export interface CartTotals {
  /** Games + add-ons, before the coupon and before any financing cost. */
  itemsTotalToman: number;
  /** Interest + flat fees of the chosen installment plans. */
  financingToman: number;
  /** Payable right now: cash lines in full + the first installment of plan lines. */
  dueNowToman: number;
  /** Everything the customer will ever pay, after the coupon. */
  commitmentToman: number;
  /** Amount to transfer today: due now + shipping − coupon. */
  payableTodayToman: number;
  hasInstallments: boolean;
}

/**
 * Summarise a cart. `discountToman` is the backend-computed coupon amount and
 * `shippingFeeToman` the selected shipping method's cost — both reduce what is
 * transferred TODAY, and the coupon also reduces the total commitment (the
 * backend spreads it over the earliest installments).
 */
export function summarizeCart(
  lines: CartLine[],
  discountToman: number,
  shippingFeeToman: number,
): CartTotals {
  const itemsTotalToman = lines.reduce((sum, l) => sum + l.baseToman, 0);
  const financingToman = lines.reduce((sum, l) => sum + l.breakdown.interestAmountToman, 0);

  const isInstallmentLine = (l: CartLine) =>
    (l.plan?.installmentCount ?? 1) > 1 && l.breakdown.stages.length > 1;

  const dueNowToman = lines.reduce(
    (sum, l) => sum + (isInstallmentLine(l) ? l.breakdown.advancePayableTodayToman : l.baseToman),
    0,
  );
  const discount = Math.max(0, discountToman || 0);

  return {
    itemsTotalToman,
    financingToman,
    dueNowToman,
    commitmentToman: Math.max(0, itemsTotalToman + financingToman - discount),
    payableTodayToman: Math.max(0, dueNowToman + shippingFeeToman - discount),
    hasInstallments: lines.some(isInstallmentLine),
  };
}
