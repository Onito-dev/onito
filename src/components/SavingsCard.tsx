import React from 'react';
import { BadgePercent, Coins, Sparkles, TrendingDown } from 'lucide-react';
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
  /** Label of the first term of the breakdown («قیمت کالا», «قیمت بازی», …). */
  priceLabel?: string;
  /** Optional footnote; the cashback one is used when none is given. */
  note?: string;
}

/**
 * «سود شما از این خرید» — ONE gold card that adds the two things a customer
 * earns into a single number.
 *
 * The store shows a discount (against the market price) and a cashback rate in
 * different places, and the cashback used to read as a footnote next to the
 * discount: the amount was never stated, so it looked like nothing. Here the
 * TOTAL saving is the headline, the breakdown sits in parentheses right under
 * it (`قیمت − تخفیف − کشبک`), and the cashback gets its own chip that says
 * where the money goes (the wallet).
 *
 * Renders nothing when there is neither a discount nor a cashback, so a product
 * with no savings never shows an empty gold box.
 */
export const SavingsCard: React.FC<SavingsCardProps> = ({
  priceToman,
  originalPriceToman,
  cashbackToman,
  cashbackRatePercent,
  priceLabel = 'قیمت',
  note,
}) => {
  // Discount = the price before the offer minus what is paid today. Both sides
  // are the SAME selection (edition / add-ons / quantity), so a stale or
  // inverted payload can only ever produce 0, never a phantom saving.
  const discount =
    typeof originalPriceToman === 'number' && originalPriceToman > priceToman
      ? originalPriceToman - priceToman
      : 0;
  const cashback = Math.max(0, Math.round(cashbackToman || 0));
  const total = discount + cashback;
  if (total <= 0) return null;

  // Share of the pre-discount price the customer keeps — the "why this card is
  // gold" number, capped so a bad payload can never print something absurd.
  const beforeToman = Math.max(priceToman + discount, 1);
  const totalPercent = Math.min(100, Math.round((total / beforeToman) * 100));
  const hasCashback = cashback > 0;

  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-[#d7a41c]/60 p-4 sm:p-5 text-[#3b2a06] shadow-[0_18px_40px_-22px_rgba(178,120,4,0.75)] bg-[linear-gradient(135deg,#fdeaad_0%,#f7d06d_34%,#e5b035_66%,#f6d888_100%)]"
      aria-label="سود شما از این خرید"
    >
      {/* Gold shine — decorative, stops for reduced-motion users. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -right-1/3 w-1/3 bg-white/30 blur-md motion-reduce:hidden animate-[onito-sweep_3.4s_ease-in-out_infinite]"
      />
      {/* A soft varnish: keeps the gold from looking flat, keeps the dark text
          readable whatever the accent preset does to the surface tokens. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.18),rgba(120,72,0,0.06))]"
      />

      <div className="relative space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-[#3b2a06]">
            <Sparkles className="w-4 h-4 text-[#8a6100]" />
            <span>سود شما از این خرید</span>
          </h3>
          <span className="flex items-center gap-1 rounded-xl bg-[#3b2a06]/12 px-2.5 py-1 text-[11px] font-black text-[#3b2a06]">
            <TrendingDown className="w-3.5 h-3.5" />
            <span>{formatNumberFa(totalPercent)}٪ سود</span>
          </span>
        </div>

        <p className="text-2xl sm:text-3xl font-black font-mono leading-tight text-[#3b2a06]">
          {formatToman(total)}
        </p>

        {/* The breakdown, spelled out in the order the store talks about it:
            price − discount − cashback. One «تومان» at the end keeps it a
            formula instead of three sentences. */}
        <p className="text-[11px] sm:text-xs font-bold font-mono text-[#573f0c] leading-relaxed">
          ({priceLabel} {formatNumberFa(priceToman)} − تخفیف {formatNumberFa(discount)}
          {hasCashback ? ` − کش‌بک ${formatNumberFa(cashback)}` : ''} تومان)
        </p>

        <div className="flex flex-wrap gap-2 pt-0.5">
          <div className="flex-1 min-w-[9.5rem] flex items-center justify-between gap-2 rounded-2xl border border-[#3b2a06]/15 bg-white/45 px-3 py-2 text-[11px] font-bold">
            <span className="flex items-center gap-1.5">
              <BadgePercent className="w-3.5 h-3.5 text-[#8a6100]" />
              <span>تخفیف نسبت به قیمت بازار</span>
            </span>
            <span className="font-mono shrink-0">{formatToman(discount)}</span>
          </div>

          {hasCashback && (
            <div className="flex-1 min-w-[9.5rem] flex items-center justify-between gap-2 rounded-2xl border border-[#3b2a06]/15 bg-white/45 px-3 py-2 text-[11px] font-bold">
              <span className="flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-[#8a6100]" />
                <span>
                  کش‌بک نقدی
                  {cashbackRatePercent && cashbackRatePercent > 0
                    ? ` (${formatNumberFa(cashbackRatePercent)}٪)`
                    : ''}
                </span>
              </span>
              <span className="font-mono shrink-0">{formatToman(cashback)}</span>
            </div>
          )}
        </div>

        <p className="text-[11px] font-medium text-[#573f0c] leading-relaxed">
          {note ??
            (hasCashback
              ? 'کش‌بک نقدی است: با تأیید هر پرداخت به کیف پول شما برمی‌گردد و برای خرید بعدی قابل خرج است.'
              : 'این مبلغ همان اندازه‌ای است که نسبت به قیمت بازار ذخیره می‌کنید.')}
        </p>
      </div>
    </section>
  );
};
