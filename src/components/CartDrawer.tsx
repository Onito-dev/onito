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
  onApplyCoupon
}) => {
  const [couponInput, setCouponInput] = useState(couponCode || '');
  const [couponMsg, setCouponMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const { tokens } = useAuth();

  if (!isOpen) return null;

  // Calculate items total including base price and addons
  const itemsTotal = items.reduce((sum, item) => {
    const addonsSum = item.selectedAddons?.reduce((aSum, a) => aSum + a.priceToman, 0) || item.addonsTotalPriceToman || 0;
    return sum + ((item.unitPriceToman + addonsSum) * item.quantity);
  }, 0);

  // Sum the amounts already selected on each product page. The cart does not
  // offer a second installment-plan selector.
  const advancePayableToday = items.reduce((sum, item) => {
    if (item.advancePayableTodayToman) {
      return sum + (item.advancePayableTodayToman * item.quantity);
    }
    const addonsSum = item.selectedAddons?.reduce((aSum, a) => aSum + a.priceToman, 0) || item.addonsTotalPriceToman || 0;
    return sum + ((item.unitPriceToman + addonsSum) * item.quantity);
  }, 0);

  // Shipping is calculated authoritatively during checkout from the selected backend method.
  // The cart only shows a neutral estimate and never claims shipping is always free.
  const shippingFee = 0;
  const finalPayableToday = Math.max(0, advancePayableToday + shippingFee - discountAmount);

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
          items: items.map((item) => ({
            productId: item.gameId,
            campaignId: item.campaignId,
            quantity: item.quantity,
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
          className="w-full sm:w-screen max-w-md min-w-0 bg-[var(--cs-surface-deep)] border-r border-white/10 shadow-2xl flex flex-col justify-between animate-in slide-in-from-left"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-lime-500/20 text-lime-400 flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">سبد خرید شما</h2>
                <span className="text-xs text-gray-400">
                  {formatNumberFa(items.length)} بازی / پیش‌خرید
                </span>
              </div>
            </div>

            <button
              id="close-cart-btn"
              onClick={onClose}
              className="p-2 rounded-xl bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-raised)] text-gray-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3">
                <div className="w-16 h-16 rounded-full bg-[var(--cs-surface-raised)] flex items-center justify-center text-gray-500">
                  <ShoppingBag className="w-8 h-8" />
                </div>
                <h3 className="font-bold text-white text-sm">سبد خرید شما خالی است</h3>
                <p className="text-xs text-gray-400 max-w-xs">
                  بازی‌ها یا پیش‌خریدهای مورد نظر خود را انتخاب کنید تا در اینجا نمایش داده شوند.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const itemAddonsSum = item.selectedAddons?.reduce((s, a) => s + a.priceToman, 0) || item.addonsTotalPriceToman || 0;
                const nominalItemCost = (item.unitPriceToman + itemAddonsSum) * item.quantity;
                const totalItemCost = item.totalPayableToman
                  ? item.totalPayableToman * item.quantity
                  : nominalItemCost;

                return (
                  <div
                    key={item.id}
                    className="bg-[var(--cs-surface-raised)] p-4 rounded-2xl border border-white/10 space-y-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-16 h-16 rounded-xl overflow-hidden bg-[var(--cs-canvas)] border border-white/10 shrink-0">
                        <img src={item.coverImage} alt={item.gameTitleFa} className="w-full h-full object-cover" />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-1">
                          <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                            {item.gameTitleFa}
                          </h4>
                          <button
                            onClick={() => onRemoveItem(item.id)}
                            className="text-gray-500 hover:text-rose-400 p-1 transition-colors"
                            title="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {item.editionName && (
                          <span className="text-[11px] text-gray-400 block mt-0.5">
                            نسخه: {item.editionName}
                          </span>
                        )}

                        {item.selectedInstallmentPlanTitle ? (
                          <span className="text-[11px] text-lime-400 font-bold block mt-0.5 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {item.selectedInstallmentPlanTitle}
                          </span>
                        ) : (
                          <span className="text-[11px] text-gray-400 block mt-0.5">پرداخت نقدی</span>
                        )}

                        <span className="text-[10px] text-gray-400 block mt-0.5">
                          تولیدکننده: {item.vendorName}
                        </span>
                      </div>
                    </div>

                    {/* Selected Optional Add-ons */}
                    {item.selectedAddons && item.selectedAddons.length > 0 && (
                      <div className="bg-[var(--cs-surface-deep)] p-2.5 rounded-xl border border-white/5 space-y-1 text-[11px]">
                        <span className="text-lime-400 font-bold flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          افزودنی‌های اختیاری انتخابی:
                        </span>
                        {item.selectedAddons.map((addon) => (
                          <div key={addon.addonId} className="flex items-center justify-between text-gray-300">
                            <span className="truncate max-w-[200px]">• {addon.titleFa}</span>
                            <span className="text-lime-400 font-mono">+{formatToman(addon.priceToman)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Price & Quantity Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                      <div>
                        {item.advancePayableTodayToman ? (
                          <div>
                            <span className="text-[10px] text-gray-400 block">پیش‌پرداخت امروز:</span>
                            <span className="text-xs font-black text-lime-400 font-mono">
                              {formatToman(item.advancePayableTodayToman * item.quantity)}
                            </span>
                            <span className="text-[10px] text-gray-500 block font-mono">
                              (مجموع کل: {formatToman(totalItemCost)})
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-extrabold text-lime-400 font-mono">
                            {formatToman(totalItemCost)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 bg-[var(--cs-surface-deep)] border border-white/10 rounded-xl p-1">
                        <button
                          onClick={() => onUpdateQuantity(item.id, -1)}
                          className="w-6 h-6 rounded-lg bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-gray-300 flex items-center justify-center transition-colors"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center font-bold text-white text-xs">
                          {formatNumberFa(item.quantity)}
                        </span>
                        <button
                          onClick={() => onUpdateQuantity(item.id, 1)}
                          className="w-6 h-6 rounded-lg bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-gray-300 flex items-center justify-center transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                  </div>
                );
              })
            )}
          </div>

          {/* Footer & Checkout Area */}
          {items.length > 0 && (
            <div className="p-4 sm:p-5 border-t border-white/10 bg-[var(--cs-surface-deep)] space-y-4">

              {/* Coupon Form */}
              <form onSubmit={handleCouponSubmit} className="flex flex-wrap sm:flex-nowrap gap-2">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="کد تخفیف (مثلا KICKSTARTER_VIP)"
                  className="flex-1 bg-[var(--cs-surface-raised)] border border-white/10 rounded-xl px-3 py-2 text-xs text-gray-200 placeholder:text-gray-500 focus:outline-none focus:border-lime-500"
                />
                <button
                  type="submit"
                  disabled={couponLoading}
                  className="bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-raised)] text-gray-200 font-bold px-3 py-2 rounded-xl text-xs transition-colors border border-white/10 disabled:opacity-50"
                >
                  {couponLoading ? '...' : 'اعمال'}
                </button>
              </form>
              {couponMsg && (
                <p className={`text-[11px] font-medium ${couponMsg.ok ? 'text-lime-400' : 'text-rose-400'}`}>{couponMsg.text}</p>
              )}
              {couponLoading && <p className="text-[11px] text-gray-400">در حال بررسی کد تخفیف...</p>}

              {/* Price Calculation Breakdown */}
              <div className="space-y-1.5 text-xs text-gray-400 pt-2 border-t border-white/10">
                <div className="flex justify-between">
                  <span>مجموع سفارش و افزودنی‌ها:</span>
                  <span className="text-gray-200 font-bold font-mono">{formatToman(itemsTotal)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>تخفیف ویژه:</span>
                    <span className="font-mono">- {formatToman(discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between"><span>هزینه ارسال:</span>
                    <span className="text-gray-400">در مرحله تسویه بر اساس روش انتخابی</span>
                </div>
                <div className="flex justify-between text-sm font-black text-white pt-2 border-t border-white/10">
                  <span>مبلغ قابل پرداخت امروز:</span>
                  <span className="text-lime-400 text-base font-mono">{formatToman(finalPayableToday)}</span>
                </div>
              </div>

              {/* Proceed to Checkout CTA */}
              <button
                id="drawer-proceed-checkout-btn"
                onClick={onProceedToCheckout}
                className="w-full bg-gradient-to-r from-green-500 to-lime-500 hover:from-green-400 hover:to-lime-400 text-black font-black py-3.5 px-6 rounded-2xl shadow-xl shadow-lime-500/20 text-xs sm:text-sm transition-transform active:scale-98 flex items-center justify-center gap-2"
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
