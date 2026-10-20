import React from 'react';
import { Sparkles } from 'lucide-react';
import { formatNumberFa, formatToman } from '../lib/utils';

interface SavingsCardProps {
  /** What the customer pays for this selection today (goods, no plan interest). */
  priceToman: number;
  /** The same selection before the discount; omitted when the store has none. */
  originalPriceToman?: number | null;
  /** Cashback this purchase earns (0 when the store pays none). */
  cashbackToman: number;
  /** Rate behind `cashbackToman`, only used to spell it out. */
  cashbackRatePercent?: number;
  /**
   * Extra amount the SELECTED installment plan adds (interest + per-installment
   * fees). It is a real cost of this purchase, so it is subtracted from the
   * discount + cashback total — switching to an interest-bearing plan must
   * lower «سود شما», and a zero-interest plan leaves it unchanged.
   */
  installmentCostToman?: number;
  /** Label of the first term of the breakdown («قیمت کالا», «قیمت بازی», …). */
  priceLabel?: string;
}

/**
 * «سود شما از این خرید» — a NARROW gold strip under the price line.
 *
 * The discount and the cashback are earned together, so their total is the
 * headline here and the split sits right next to it (`قیمت − تخفیف − کش‌بک`).
 * It used to be a full card with its own headline number, chips and footnote;
 * on the price card it took more room than the price itself, so it is now one
 * short line: the number, the percentage, and the formula — nothing else.
 *
 * Renders nothing when there is neither a discount nor a cashback, so a product
 * with no savings never shows an empty gold strip.
 */
export const SavingsCard: React.FC<SavingsCardProps> = ({
  priceToman,
  originalPriceToman,
  cashbackToman,
  cashbackRatePercent,
  installmentCostToman,
  priceLabel = 'قیمت',
}) => {
  // Discount = the price before the offer minus what is paid today. Both sides
  // are the SAME selection (edition / add-ons / quantity), so a stale or
  // inverted payload can only ever produce 0, never a phantom saving.
  const discount =
    typeof originalPriceToman === 'number' && originalPriceToman > priceToman
      ? originalPriceToman - priceToman
      : 0;
  const cashback = Math.max(0, Math.round(cashbackToman || 0));
  // Paying in installments can cost extra (interest/fees). That cost belongs to
  // THIS purchase, so the advertised profit is the offer minus it. A negative
  // net result means the plan consumed the whole offer — show ۰, never a
  // negative «سود».
  const installmentCost = Math.max(0, Math.round(installmentCostToman || 0));
  const grossSaving = discount + cashback;
  const total = Math.max(0, grossSaving - installmentCost);
  // Nothing is being offered at all → no gold strip. If an offer EXISTS but the
  // selected plan eats it, the strip stays (with ۰) so the customer can see WHY
  // the profit dropped instead of watching the card silently disappear.
  if (grossSaving <= 0) return null;

  // Share of the pre-discount price the customer keeps, capped so a bad payload
  // can never print something absurd.
  const beforeToman = Math.max(priceToman + discount, 1);
  const totalPercent = Math.min(100, Math.round((total / beforeToman) * 100));
  const hasCashback = cashback > 0;
  const rate = cashbackRatePercent && cashbackRatePercent > 0 ? ` (${formatNumberFa(cashbackRatePercent)}٪)` : '';

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-[#d7a41c]/60 bg-[linear-gradient(135deg,#fdeaad_0%,#f7d06d_45%,#f6d888_100%)] px-3 py-2 text-[#3b2a06] shadow-[0_10px_22px_-18px_rgba(178,120,4,0.85)]"
      aria-label="سود شما از این خرید"
    >
      {/* Gold shine — decorative, stops for reduced-motion users. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -right-1/3 w-1/3 bg-white/30 blur-md motion-reduce:hidden animate-[onito-sweep_3.4s_ease-in-out_infinite]"
      />

      <div className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="flex items-center gap-1.5 text-[11px] font-black">
          <Sparkles className="w-3.5 h-3.5 text-[#8a6100]" />
          <span>سود شما از این خرید</span>
        </span>

        <span className="flex items-baseline gap-2">
          <strong className="text-base font-black font-mono leading-none">{formatToman(total)}</strong>
          <span className="rounded-lg bg-[#3b2a06]/12 px-2 py-0.5 text-[10px] font-black">
            {formatNumberFa(totalPercent)}٪ سود
          </span>
        </span>

        {/* The breakdown, spelled out in the order the store talks about it:
            price − discount − cashback. One «تومان» at the end keeps it a
            formula instead of three sentences. */}
        <span className="w-full text-[10px] font-bold font-mono leading-snug text-[#573f0c]">
          ({priceLabel} {formatNumberFa(priceToman)} − تخفیف {formatNumberFa(discount)}
          {hasCashback ? ` − کش‌بک${rate} ${formatNumberFa(cashback)}` : ''}
          {installmentCost > 0 ? ` − هزینهٔ اقساط ${formatNumberFa(installmentCost)}` : ''} تومان)
          {hasCashback ? ' · کش‌بک نقدی، قابل خرج در خرید بعدی' : ''}
        </span>
      </div>
    </div>
  );
};
