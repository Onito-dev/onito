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

/**
 * Cashback the CART will earn once its payments are approved, priced the way
 * the backend credits it (`CashbackService.grant`): each line's effective rate
 * applied to that line's GOODS after its share of the coupon — the coupon is
 * spread over the lines in proportion to their totals, and shipping, interest
 * and per-installment fees are never part of the base.
 *
 * A line with no rate (an old persisted cart, or a product the backend reports
 * 0 for) contributes nothing. This is a display estimate: the order snapshots
 * the real rate server-side when it is created.
 */
export interface CartCashback {
  totalToman: number;
  byItemId: Record<string, number>;
}

export function cartCashback(
  lines: CartLine[],
  discountToman: number,
): CartCashback {
  const itemsTotalToman = lines.reduce((sum, l) => sum + l.baseToman, 0);
  const discount = Math.max(0, discountToman || 0);
  const byItemId: Record<string, number> = {};
  let totalToman = 0;
  let assignedCoupon = 0;

  lines.forEach((line, index) => {
    // Same proportional split the API performs on bigints: the last line takes
    // the rounding remainder, so the parts add up to the whole coupon.
    const isLast = index === lines.length - 1;
    const couponShare =
      itemsTotalToman > 0
        ? isLast
          ? discount - assignedCoupon
          : Math.round((line.baseToman * discount) / itemsTotalToman)
        : 0;
    assignedCoupon += couponShare;

    const rate = line.plan?.cashbackEnabled === false ? 0 : (line.item.cashbackPercent ?? 0);
    const eligible = Math.max(0, line.baseToman - Math.max(0, couponShare));
    const amount = rate > 0 ? Math.round((eligible * rate) / 100) : 0;
    byItemId[line.item.id] = amount;
    totalToman += amount;
  });

  return { totalToman, byItemId };
}

/**
 * Toman the cart's PRODUCT discounts save: each line's pre-discount unit price
 * minus the price actually charged (what the line was added with — the order
 * snapshots the same pair server-side). The coupon is a separate, order-level
 * discount and is NOT counted here, or the two would be double-shown.
 *
 * A line with no known original price contributes nothing; the saving is never
 * re-derived from the live catalog, so an admin editing a product cannot rewrite
 * what a cart or an order already states.
 */
export function cartSavedToman(lines: CartLine[]): number {
  return lines.reduce((sum, l) => {
    const original = l.item.originalUnitPriceToman;
    const unit = l.item.unitPriceToman;
    if (!original || !unit || original <= unit) return sum;
    return sum + (original - unit) * l.item.quantity;
  }, 0);
}

/**
 * Discount percentage of one line's unit price, or 0 when it carries no known
 * discount. Rounded to the nearest whole percent, matching how the detail pages
 * advertise it.
 */
export function lineDiscountPercent(item: CartItem): number {
  const original = item.originalUnitPriceToman;
  const unit = item.unitPriceToman;
  if (!original || !unit || original <= unit) return 0;
  return Math.round(((original - unit) / original) * 100);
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
  /**
   * What the customer transfers today: the first (coupon-reduced) installment of
   * every plan line + `externalDueToman`.
   */
  payableTodayToman: number;
  hasInstallments: boolean;
  /** Σ of every plan line's whole schedule, before the coupon. */
  scheduleTotalToman: number;
  /** The coupon share the API absorbs into the installment schedule. */
  scheduleDiscountToman: number;
  /**
   * Amount owed OUTSIDE the installment schedule — the card-to-card receipt the
   * checkout uploads to the ORDER: cash lines + shipping − the coupon share the
   * schedule did not absorb.
   */
  externalDueToman: number;
  /**
   * The FIRST installment («پیش‌پرداخت») of every plan line, after the coupon —
   * the only part of an installment order the wallet may settle. It is exactly
   * `payableTodayToman − externalDueToman`, and it matches the server's schedule
   * because the coupon is spread over the EARLIEST installments first on both
   * sides.
   */
  advanceToman: number;
}

/**
 * Summarise a cart. `discountToman` is the backend-computed coupon amount and
 * `shippingFeeToman` the sum of the methods selected for the individual lines
 * (the checkout now lets each game choose its own shipping method).
 *
 * The coupon is applied ONCE, on the server, and it lands in two places at the
 * same time: the order's `finalPayableToman` drops by the full amount, and
 * `InstallmentsService.applyDiscountToSchedule` spreads the same amount over the
 * earliest pending installments (clamped at each installment's own amount — so
 * the schedule can absorb at most its own total). These helpers mirror that
 * split. The amount transferred outside the schedule (`externalDueToman`) is
 * therefore `total − Σ(installments after the coupon)`, and it never subtracts
 * the coupon a second time: doing that used to make the sum of all recorded
 * payments (schedule + order receipt) come out BELOW the order total whenever a
 * cart mixed cash and installment lines, or had installments plus shipping.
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
  const installmentLines = lines.filter(isInstallmentLine);

  const dueNowToman = lines.reduce(
    (sum, l) => sum + (isInstallmentLine(l) ? l.breakdown.advancePayableTodayToman : l.baseToman),
    0,
  );
  const discount = Math.max(0, discountToman || 0);
  const shipping = Math.max(0, shippingFeeToman || 0);

  const scheduleTotalToman = installmentLines.reduce(
    (sum, l) => sum + l.breakdown.totalPayableToman,
    0,
  );
  const scheduleDiscountToman = Math.min(discount, scheduleTotalToman);
  const scheduleAfterDiscountToman = scheduleTotalToman - scheduleDiscountToman;

  // Everything owed = items + financing + shipping − coupon.
  const totalOwedToman = Math.max(0, itemsTotalToman + financingToman + shipping - discount);
  const externalDueToman = Math.max(0, totalOwedToman - scheduleAfterDiscountToman);

  // The coupon eats the earliest installments first, so the advances lose at
  // most `min(coupon, advances)` — the same figure the API's schedule shows.
  const advancesToman = installmentLines.reduce(
    (sum, l) => sum + l.breakdown.advancePayableTodayToman,
    0,
  );
  const advanceAfterCouponToman = Math.max(
    0,
    advancesToman - Math.min(scheduleDiscountToman, advancesToman),
  );

  return {
    itemsTotalToman,
    financingToman,
    dueNowToman,
    commitmentToman: Math.max(0, itemsTotalToman + financingToman - discount),
    payableTodayToman: externalDueToman + advanceAfterCouponToman,
    hasInstallments: installmentLines.length > 0,
    scheduleTotalToman,
    scheduleDiscountToman,
    externalDueToman,
    advanceToman: advanceAfterCouponToman,
  };
}
