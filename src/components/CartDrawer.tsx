import React, { useState } from 'react';
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingBag,
  ArrowLeft,
  Tag,
  Sparkles,
  CreditCard,
  CheckCircle2,
  Package,
  Calendar
} from 'lucide-react';
import { CartItem } from '../types';
import { formatToman, formatNumberFa } from '../lib/utils';
import { buildCartLines, cartCashback, cartSavedToman, lineBaseToman, lineDiscountPercent, summarizeCart } from '../lib/pricing';
import { planToConfig, resolveBackendPlan, type PublicPaymentPlan } from '../lib/payment-plans';
import { useAuth } from '../context/AuthContext';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (itemId: string, delta: number) => void;
  onRemoveItem: (itemId: string) => void;
  onProceedToCheckout: () => void;
  couponCode: string;
  setCouponCode: (code: string) => void;
  discountAmount: number;
  /** Real backend installment plans; used to price installment lines. */
  paymentPlans?: PublicPaymentPlan[];
  onApplyCoupon: (code: string, discountToman: number) => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
  couponCode,
  setCouponCode,
  discountAmount,
  paymentPlans = [],
  onApplyCoupon
}) => {
  const [couponInput, setCouponInput] = useState(couponCode || '');
  const [couponMsg, setCouponMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const { tokens } = useAuth();

  if (!isOpen) return null;

  // One pricing path for the whole app (lib/pricing.ts): the same backend
  // formula the checkout and the orders API use, with each line's plan resolved
  // to a REAL backend plan. Shipping is added during checkout from the selected
  // method, so the cart only shows the items + coupon.
  const lines = buildCartLines(items, (item) => {
    const real = resolveBackendPlan(item.installmentPlan, paymentPlans);
    return real ? planToConfig(real) : null;
  });
  const totals = summarizeCart(lines, discountAmount, 0);
  const itemsTotal = totals.itemsTotalToman;
  const finalPayableToday = totals.payableTodayToman;
  // The cashback this cart will earn as its payments are approved — priced with
  // the same per-line rates the server snapshots at order time.
  const cashback = cartCashback(lines, discountAmount);
  // The PRODUCT discounts carried by the lines, priced from each line's own
  // stamped original price — separate from the coupon (`discountAmount`).
  const savedToman = cartSavedToman(lines);

  // Coupon codes are validated by the BACKEND against this exact cart; the
  // discount shown is the server-computed amount the order will actually apply.
  const handleCouponSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = couponInput.trim();
    if (!code) return;

    if (!tokens?.accessToken) {
      setCouponMsg({ text: 'برای استفاده از کد تخفیف ابتدا وارد حساب شوید.', ok: false });
      return;
    }

    setCouponLoading(true);
    setCouponMsg(null);
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokens.accessToken}`,
        },
        body: JSON.stringify({
          code,
          // The pre-check must price the cart exactly like the order does: a
          // campaign TIER overrides the product price, add-ons are charged once
          // per line, and the RESOLVED plan id travels so the backend can tell
          // an installment line from a cash one (a code scoped to installments
          // must match here exactly as it does at order time). Sending only
          // productId/quantity made the shown discount — and the min-purchase
          // test — disagree with what the order transaction then applied.
          items: lines.map((line) => ({
            productId: line.item.gameId,
            campaignId: line.item.campaignId,
            campaignTierId: line.item.tierId,
            installmentPlanId:
              line.plan && line.plan.installmentCount > 1 ? line.plan.id : undefined,
            quantity: line.item.quantity,
            addons: line.item.selectedAddons?.map((addon) => ({
              addonId: addon.addonId,
              quantity: 1,
            })),
          })),
        }),
      });
      const result = await res.json();
      if (res.ok && result.success && result.data?.valid) {
        const amount = Number(result.data.discountToman) || 0;
        onApplyCoupon(result.data.code, amount);
        setCouponMsg({
          text: `کد تخفیف ${result.data.code} اعمال شد — ${formatToman(amount)} تخفیف از مبلغ کسر می‌شود 🎉`,
          ok: true,
        });
      } else {
        onApplyCoupon('', 0);
        setCouponMsg({ text: result.message || 'کد تخفیف نامعتبر یا منقضی شده است.', ok: false });
      }
    } catch {
      onApplyCoupon('', 0);
      setCouponMsg({ text: 'خطا در بررسی کد تخفیف؛ دوباره تلاش کنید.', ok: false });
    } finally {
      setCouponLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
      />

      <div className="fixed inset-y-0 left-0 w-full sm:w-auto max-w-full flex pl-0 sm:pl-10">
        <div
          id="cart-drawer-panel"
          className="w-full sm:w-screen max-w-md min-w-0 bg-[var(--cs-surface)] border-r border-[var(--cn-200)]/70 dark:border-white/10 shadow-2xl flex flex-col justify-between animate-in slide-in-from-left"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-[var(--cn-200)]/60 dark:border-white/10 flex items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--cs-text)]">سبد خرید شما</h2>
                <span className="text-xs text-[var(--cs-text-muted)]">
                  {formatNumberFa(items.length)} بازی / پیش‌خرید
                </span>
              </div>
            </div>

            <button
              id="close-cart-btn"
              onClick={onClose}
              aria-label="بستن سبد خرید"
              className="p-2 min-w-11 min-h-11 flex items-center justify-center rounded-xl bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3">
                <div className="w-16 h-16 rounded-full bg-[var(--cs-surface-raised)] flex items-center justify-center text-[var(--cs-text-muted)]">
                  <ShoppingBag className="w-8 h-8" />
                </div>
                <h3 className="font-bold text-[var(--cs-text)] text-sm">سبد خرید شما خالی است</h3>
                <p className="text-xs text-[var(--cs-text-muted)] max-w-xs">
                  بازی‌ها یا پیش‌خریدهای مورد نظر خود را انتخاب کنید تا در اینجا نمایش داده شوند.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const line = lines.find(l => l.item.id === item.id);
                const isInstallment = (line?.plan?.installmentCount ?? 1) > 1;
                // The product discount this line was added with (0 = none).
                const lineDiscount = lineDiscountPercent(item);
                const totalItemCost = line ? line.breakdown.totalPayableToman : lineBaseToman(item);
                const advanceItemCost = line ? line.breakdown.advancePayableTodayToman : totalItemCost;

                return (
                  <div
                    key={item.id}
                    className="bg-[var(--cs-surface-raised)] p-4 rounded-2xl border border-[var(--cn-200)]/70 dark:border-white/10 space-y-3 shadow-xs"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-16 h-16 rounded-xl overflow-hidden bg-[var(--cs-canvas)] border border-[var(--cn-200)]/60 dark:border-white/10 shrink-0">
                        <img src={item.coverImage} alt={item.gameTitleFa} className="w-full h-full object-cover" />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-1">
                          <h4 className="text-xs sm:text-sm font-bold text-[var(--cs-text)] truncate">
                            {item.gameTitleFa}
                          </h4>
                          <button
                            onClick={() => onRemoveItem(item.id)}
                            className="text-[var(--cs-text-muted)] hover:text-rose-500 min-w-11 min-h-11 flex items-center justify-center transition-colors"
                            title="حذف"
                            aria-label={`حذف ${item.gameTitleFa} از سبد`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {item.editionName && (
                          <span className="text-[11px] text-[var(--cs-text-muted)] block mt-0.5">
                            نسخه: {item.editionName}
                          </span>
                        )}

                        {item.selectedInstallmentPlanTitle ? (
                          <span className="text-[11px] text-violet-600 dark:text-violet-400 font-bold block mt-0.5 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {item.selectedInstallmentPlanTitle}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--cs-text-muted)] block mt-0.5">پرداخت نقدی</span>
                        )}

                        <span className="text-[10px] text-[var(--cs-text-muted)] block mt-0.5">
                          تولیدکننده: {item.vendorName}
                        </span>
                      </div>
                    </div>

                    {/* Selected Optional Add-ons */}
                    {item.selectedAddons && item.selectedAddons.length > 0 && (
                      <div className="bg-[var(--cs-surface)] p-2.5 rounded-xl border border-[var(--cn-200)]/60 dark:border-white/5 space-y-1 text-[11px]">
                        <span className="text-violet-600 dark:text-violet-400 font-bold flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          افزودنی‌های اختیاری انتخابی:
                        </span>
                        {item.selectedAddons.map((addon) => (
                          <div key={addon.addonId} className="flex items-center justify-between text-[var(--cs-text-muted)]">
                            <span className="truncate max-w-[200px]">• {addon.titleFa}</span>
                            <span className="text-violet-600 dark:text-violet-400 font-mono">+{formatToman(addon.priceToman)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Price & Quantity Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--cn-200)]/60 dark:border-white/10">
                      <div>
                        {isInstallment ? (
                          <div>
                            <span className="text-[10px] text-[var(--cs-text-muted)] block">پیش‌پرداخت امروز:</span>
                            <span className="text-xs font-black text-violet-600 dark:text-violet-400 font-mono">
                              {formatToman(advanceItemCost)}
                            </span>
                            <span className="text-[10px] text-[var(--cs-text-muted)] block font-mono">
                              (مجموع کل: {formatToman(totalItemCost)})
                            </span>
                          </div>
                        ) : (
                          <span className="flex flex-wrap items-baseline gap-1.5">
                            <span className="text-xs font-extrabold text-violet-600 dark:text-violet-400 font-mono">
                              {formatToman(totalItemCost)}
                            </span>
                            {/* The offer this line was added with: the struck-through
                                original price, read from the line itself. */}
                            {lineDiscount > 0 && (
                              <>
                                <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-1.5 py-0.5">
                                  ٪{formatNumberFa(lineDiscount)} تخفیف
                                </span>
                                <span className="text-[10px] text-[var(--cs-text-muted)] line-through font-mono">
                                  {formatToman((item.originalUnitPriceToman ?? 0) * item.quantity)}
                                </span>
                              </>
                            )}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 bg-[var(--cs-surface)] border border-[var(--cn-200)]/70 dark:border-white/10 rounded-xl p-1">
                        <button
                          onClick={() => onUpdateQuantity(item.id, -1)}
                          aria-label={`کاهش تعداد ${item.gameTitleFa}`}
                          className="w-11 h-11 rounded-lg bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text)] flex items-center justify-center transition-colors"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center font-bold text-[var(--cs-text)] text-xs">
                          {formatNumberFa(item.quantity)}
                        </span>
                        <button
                          onClick={() => onUpdateQuantity(item.id, 1)}
                          aria-label={`افزایش تعداد ${item.gameTitleFa}`}
                          className="w-11 h-11 rounded-lg bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text)] flex items-center justify-center transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Per-line cashback, so a mixed cart shows which line pays what. */}
                    {(cashback.byItemId[item.id] ?? 0) > 0 && (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        <span className="flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          {item.cashbackPercent ? `کشبک ٪${formatNumberFa(item.cashbackPercent)}:` : 'کشبک:'}
                        </span>
                        <span className="font-mono">+{formatToman(cashback.byItemId[item.id])}</span>
                      </div>
                    )}

                  </div>
                );
              })
            )}
          </div>

          {/* Footer & Checkout Area */}
          {items.length > 0 && (
            <div className="p-4 sm:p-5 border-t border-[var(--cn-200)]/60 dark:border-white/10 bg-[var(--cs-surface)] space-y-4">

              {/* Coupon Form */}
              <form onSubmit={handleCouponSubmit} className="flex flex-wrap sm:flex-nowrap gap-2">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="کد تخفیف (مثلا KICKSTARTER_VIP)"
                  className="flex-1 min-h-11 bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/70 dark:border-white/10 rounded-xl px-3 py-2 text-xs text-[var(--cs-text)] placeholder:text-[var(--cs-text-muted)] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                />
                <button
                  type="submit"
                  disabled={couponLoading}
                  className="min-h-11 bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text)] font-bold px-4 py-2 rounded-xl text-xs transition-colors border border-[var(--cn-200)]/70 dark:border-white/10 disabled:opacity-50"
                >
                  {couponLoading ? '...' : 'اعمال'}
                </button>
              </form>
              {couponMsg && (
                <p className={`text-[11px] font-medium ${couponMsg.ok ? 'text-violet-600 dark:text-violet-400' : 'text-rose-500'}`}>{couponMsg.text}</p>
              )}
              {couponLoading && <p className="text-[11px] text-[var(--cs-text-muted)]">در حال بررسی کد تخفیف...</p>}

              {/* Price Calculation Breakdown */}
              <div className="space-y-1.5 text-xs text-[var(--cs-text-muted)] pt-2 border-t border-[var(--cn-200)]/60 dark:border-white/10">
                <div className="flex justify-between">
                  <span>مجموع سفارش و افزودنی‌ها:</span>
                  <span className="text-[var(--cs-text)] font-bold font-mono">{formatToman(itemsTotal)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-violet-600 dark:text-violet-400">
                    <span>تخفیف ویژه:</span>
                    <span className="font-mono">- {formatToman(discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>هزینه ارسال:</span>
                  <span className="text-[var(--cs-text-muted)]">در مرحله تسویه بر اساس روش انتخابی</span>
                </div>
                <div className="flex justify-between text-sm font-black text-[var(--cs-text)] pt-2 border-t border-[var(--cn-200)]/60 dark:border-white/10">
                  <span>مبلغ قابل پرداخت امروز:</span>
                  <span className="text-violet-600 dark:text-violet-400 text-base font-mono">{formatToman(finalPayableToday)}</span>
                </div>
              </div>

              {/* The product discounts the lines were added with. Purely the
                  saving already inside the prices above (never subtracted a
                  second time), read from each line's own original price. */}
              {savedToman > 0 && (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5">
                  <span className="shrink-0 rounded-xl bg-emerald-600/20 px-2.5 py-1.5 text-sm font-black text-emerald-700 dark:text-emerald-300">
                    ٪
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-xs font-black text-emerald-700 dark:text-emerald-300">
                      میزان تخفیف و سود شما از این خرید: {formatToman(savedToman)}
                    </strong>
                  </span>
                </div>
              )}

              {/* The cashback promise, carried from the product page to checkout. */}
              {cashback.totalToman > 0 && (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-gradient-to-l from-emerald-500/15 via-emerald-500/10 to-teal-500/10 px-3.5 py-3">
                  <span className="shrink-0 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 px-2.5 py-1.5 text-sm font-black text-white shadow-md shadow-emerald-600/30">
                    🎁
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-xs font-black text-emerald-700 dark:text-emerald-300">
                      کشبک این سفارش: {formatToman(cashback.totalToman)}
                    </strong>
                    <span className="block text-[10px] font-bold text-[var(--cs-text-secondary)] mt-0.5 leading-relaxed">
                      پس از تأیید هر پرداخت، همین مبلغ به کیف پول شما برمی‌گردد.
                    </span>
                  </span>
                </div>
              )}

              {/* Proceed to Checkout CTA */}
              <button
                id="drawer-proceed-checkout-btn"
                onClick={onProceedToCheckout}
                className="w-full bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-black py-3.5 px-6 rounded-2xl shadow-xl shadow-violet-600/25 text-xs sm:text-sm transition-transform active:scale-98 flex items-center justify-center gap-2"
              >
                <span>ادامه فرآیند تسویه حساب و واریز پیش‌ثبت‌نام</span>
                <ArrowLeft className="w-4 h-4" />
              </button>

            </div>
          )}

        </div>
      </div>
    </div>
  );
};
