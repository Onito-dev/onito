import { CatalogImage } from './CatalogImage';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Eye,
  Loader2,
  MapPin,
  Package,
  Puzzle,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Order, Vendor } from '../types';
import { formatToman, formatNumberFa } from '../lib/utils';
import { resolveOrderVendor } from '../lib/order-mapper';
import { canPayOrder, isCustomerOrderVisible } from '../lib/customer-orders';
import { useAuth, readStoredAccessToken } from '../context/AuthContext';
import { ReceiptUploadModal, ReceiptUploadTarget } from './ReceiptUploadModal';
import { OrderShipments } from './OrderShipments';

interface OrderDetailViewProps {
  orderId: string;
  /** Changes to the list trigger a fresh permission/status check on the server. */
  orders: Order[];
  vendors?: Vendor[];
  isAuthenticated: boolean;
  /** True while App is (re)reading the order list. */
  isLoading?: boolean;
  onSubmitReceipt: (
    orderId: string,
    data: { receiptImageUrl: string; installmentNumber?: number; cartItemId?: string }
  ) => Promise<{ ok: boolean; message: string }>;
  onBack: () => void;
}

/**
 * `/orders/[id]` — one order, in full: every line with its add-ons, the money
 * breakdown, the installment schedule and each receipt already on record.
 *
 * Always revalidate access before opening an invoice: an order in App's list
 * may have been cancelled since that list was loaded.
 */
export const OrderDetailView: React.FC<OrderDetailViewProps> = ({
  orderId,
  orders,
  vendors,
  isAuthenticated,
  isLoading = false,
  onSubmitReceipt,
  onBack,
}) => {
  const { tokens, refreshSession } = useAuth();
  const [fetchedOrder, setFetchedOrder] = useState<Order | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [payTarget, setPayTarget] = useState<ReceiptUploadTarget | null>(null);
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  const listedOrder = useMemo(() => orders.find((o) => o.id === orderId) ?? null, [orders, orderId]);
  const currentOrder = fetchedOrder?.id === orderId ? fetchedOrder : null;
  const order = isAuthenticated && !isFetching && !fetchError && currentOrder &&
    isCustomerOrderVisible(currentOrder) ? currentOrder : null;

  // Use the authenticated endpoint even for an order already in the list.
  useEffect(() => {
    if (!isAuthenticated || !tokens?.accessToken) return;
    let cancelled = false;
    setIsFetching(true);
    setFetchedOrder(null);
    setPayTarget(null);
    setFetchError(null);
    const load = async () => {
      const get = (token: string) => fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      let response = await get(tokens.accessToken);
      if (response.status === 401 && await refreshSession()) {
        const token = readStoredAccessToken();
        if (token) response = await get(token);
      }
      return response;
    };
    load()
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !body?.success || !body.data) {
          setFetchError(body?.message || 'این سفارش پیدا نشد یا به حساب شما تعلق ندارد.');
          return;
        }
        setFetchedOrder(body.data as Order);
      })
      .catch(() => {
        if (!cancelled) setFetchError('ارتباط با سرور برقرار نشد؛ لطفاً دوباره تلاش کنید.');
      })
      .finally(() => {
        if (!cancelled) setIsFetching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [orderId, listedOrder, isAuthenticated, tokens?.accessToken, refreshSession]);

  const goBackHeader = (
    <button
      id="order-detail-back"
      onClick={onBack}
      className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--cs-text-muted)] hover:text-violet-600 dark:hover:text-violet-400 transition-colors bg-[var(--cs-surface-deep)] px-3 py-1.5 rounded-xl border border-[var(--cs-border-subtle)]"
    >
      <ArrowRight className="w-4 h-4" />
      <span>بازگشت به سفارش‌ها و اقساط</span>
    </button>
  );

  if (!order) {
    return (
      <div data-store-page="OrderDetailView" className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-6 sm:py-10 space-y-5 animate-in fade-in">
        {goBackHeader}
        {!isAuthenticated ? (
          <div data-store-ui="panel" className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-3xl p-10 text-center space-y-2">
            <ShieldCheck className="w-10 h-10 text-[var(--cs-text-muted)] mx-auto" />
            <h2 className="text-base font-bold text-[var(--cs-text)]">برای دیدن جزئیات سفارش وارد شوید</h2>
            <p className="text-xs text-[var(--cs-text-muted)]">این صفحه فقط سفارش‌های حساب شما را نشان می‌دهد.</p>
          </div>
        ) : isFetching || isLoading ? (
          <div data-store-ui="panel" className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-3xl p-10 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-violet-600 dark:text-violet-400 mx-auto animate-spin" />
            <p className="text-xs text-[var(--cs-text-muted)]">در حال دریافت جزئیات سفارش…</p>
          </div>
        ) : (
          <div data-store-ui="panel" className="bg-[var(--cs-surface-deep)] border border-rose-500/25 rounded-3xl p-10 text-center space-y-3">
            <Package className="w-10 h-10 text-rose-600 dark:text-rose-400 mx-auto" />
            <h2 className="text-base font-bold text-[var(--cs-text)]">
              {currentOrder?.orderStatus === 'cancelled'
                ? 'این سفارش لغو شده است و امکان بازکردن یا پرداخت ندارد.'
                : fetchError || 'این سفارش در فهرست شما پیدا نشد.'}
            </h2>
            <button
              onClick={onBack}
              className="text-xs font-bold text-violet-600 dark:text-violet-400 hover:underline"
            >
              بازگشت به فهرست سفارش‌ها
            </button>
          </div>
        )}
      </div>
    );
  }

  const isInstallmentOrder = Boolean(
    (order.installmentSchedule && order.installmentSchedule.length > 0) ||
      (order.installmentStages && order.installmentStages.length > 0)
  );
  const schedule = order.installmentSchedule ?? [];
  const scheduleTotalToman = schedule.reduce((sum, inst) => sum + inst.amountToman, 0);
  const paidToman = schedule.filter((i) => i.status === 'paid').reduce((sum, i) => sum + i.amountToman, 0);
  const vendor = resolveOrderVendor(order, vendors);
  const owesOutsideSchedule = scheduleTotalToman < order.finalPayableToman;
  const canUploadOrderReceipt = canPayOrder(order) && (order.paymentStatus === 'pending' || order.paymentStatus === 'rejected');
  const orderReceiptUnderReview =
    order.paymentStatus === 'receipt_uploaded' ||
    order.paymentStatus === 'under_review' ||
    order.paymentStatus === 'pending_receipt';

  const statusLabel = (() => {
    switch (order.paymentStatus) {
      case 'verified_paid':
      case 'paid':
        return { text: 'فیش تایید شده / پرداخت کامل', className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25' };
      case 'receipt_uploaded':
      case 'under_review':
      case 'pending_receipt':
        return { text: 'رسید در حال بررسی ناشر', className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25' };
      case 'installments_active':
        return { text: 'اقساط فعال', className: 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/25' };
      case 'rejected':
        return { text: 'فیش رد شده — نیاز به ارسال مجدد', className: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25' };
      case 'refunded':
        return { text: 'استرداد شده', className: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25' };
      default:
        return { text: 'در انتظار تسویه یا فیش', className: 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)] border-[var(--cs-border-subtle)]' };
    }
  })();

  return (
    <div data-store-page="OrderDetailView" className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-5 animate-in fade-in">
      {goBackHeader}

      {/* Header */}
      <div data-store-ui="page-header" className="bg-gradient-to-br from-emerald-500/[0.04] to-[var(--cs-surface-deep)] border border-emerald-500/10 rounded-3xl p-4 sm:p-6 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <h1 className="text-lg sm:text-xl font-black text-[var(--cs-text)] font-mono">
              سفارش {order.orderNumber}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--cs-text-muted)]">
              <span>تاریخ ثبت: {order.createdAtFa}</span>
              <span>•</span>
              <span>
                روش پرداخت:{' '}
                <strong className="text-[var(--cs-text-secondary)]">
                  {order.paymentMethod === 'installments'
                    ? 'اقساط کارت‌به‌کارت'
                    : order.paymentMethod === 'wallet'
                      ? 'کیف پول'
                      : order.paymentMethod === 'online_gateway'
                        ? 'درگاه آنلاین'
                        : 'کارت‌به‌کارت'}
                </strong>
              </span>
            </div>
          </div>

          <span className={`inline-flex items-center gap-1 border text-[11px] font-bold px-3 py-1.5 rounded-xl ${statusLabel.className}`}>
            <Clock className="w-3.5 h-3.5" />
            {statusLabel.text}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-[var(--cs-border-subtle)]">
            <span className="text-[10px] text-[var(--cs-text-muted)] block">مبلغ کل فاکتور</span>
            <strong className="text-sm font-black text-violet-600 dark:text-violet-400 font-mono">
              {formatToman(order.finalPayableToman)}
            </strong>
          </div>
          <div className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-[var(--cs-border-subtle)]">
            <span className="text-[10px] text-[var(--cs-text-muted)] block">تعداد اقلام</span>
            <strong className="text-sm font-black text-[var(--cs-text)] font-mono">
              {formatNumberFa(order.items.length)}
            </strong>
          </div>
          {isInstallmentOrder && (
            <div className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-[var(--cs-border-subtle)]">
              <span className="text-[10px] text-[var(--cs-text-muted)] block">پرداخت‌شده از اقساط</span>
              <strong className="text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono">
                {formatToman(paidToman)}
              </strong>
            </div>
          )}
          {order.cashbackEarnedToman ? (
            <div className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-emerald-500/25">
              <span className="text-[10px] text-[var(--cs-text-muted)] block flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> کشبک این سفارش
              </span>
              <strong className="text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono">
                +{formatToman(order.cashbackEarnedToman)}
              </strong>
            </div>
          ) : null}
        </div>
      </div>

      <OrderShipments shipments={order.shipments} />

      {/* Items + add-ons */}
      <div data-store-ui="panel" className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-3xl p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
          <Package className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          <span>اقلام سفارش و آیتم‌های اضافی</span>
        </h2>

        <div className="space-y-3">
          {order.items.map((item) => {
            const addons = item.selectedAddons ?? [];
            const itemTitle = item.gameTitleFa || item.titleFa || 'کالا';
            return (
              <div
                key={item.id || itemTitle}
                className="bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="flex items-start gap-3">
                  {item.coverImage ? (
                    <CatalogImage
                      src={item.coverImage}
                      alt={itemTitle}
                      className="w-14 h-14 rounded-xl object-cover border border-[var(--cs-border-subtle)] shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] flex items-center justify-center shrink-0">
                      <Package className="w-5 h-5 text-[var(--cs-text-muted)]" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm font-bold text-[var(--cs-text)]">
                          {itemTitle}
                        </h3>
                        {item.editionName && <span className="text-xs text-[var(--cs-text-secondary)] block">نسخه: {item.editionName}</span>}
                        {item.vendorName && (
                          <span className="text-[11px] text-[var(--cs-text-muted)] block">
                            ناشر: {item.vendorName}
                          </span>
                        )}
                        {item.selectedInstallmentPlanTitle && (
                          <span className="text-[11px] text-violet-600 dark:text-violet-400 block">
                            طرح پرداخت: {item.selectedInstallmentPlanTitle}
                          </span>
                        )}
                        {item.shippingMethodName && (
                          <span className="text-[11px] text-[var(--cs-text-secondary)] block">
                            روش ارسال: {item.shippingMethodName}
                          </span>
                        )}
                        {item.isKickstarter && (
                          <span className="inline-flex items-center gap-1 mt-1 bg-violet-500/15 text-violet-600 dark:text-violet-300 text-[10px] font-bold px-2 py-0.5 rounded">
                            🔥 پیش‌خرید کیک‌استارتر
                          </span>
                        )}
                      </div>
                      <div className="text-left shrink-0">
                        <span className="text-[11px] text-[var(--cs-text-muted)] block">
                          {formatNumberFa(item.quantity)} × {formatToman(item.unitPriceToman)}
                        </span>
                        <strong className="text-xs font-black text-[var(--cs-text)] font-mono block">
                          {formatToman(item.unitPriceToman * item.quantity + (item.addonsTotalPriceToman ?? 0))}
                        </strong>
                        {item.originalUnitPriceToman && item.originalUnitPriceToman > item.unitPriceToman ? (
                          <span className="text-[10px] text-[var(--cs-text-muted)] line-through font-mono block">
                            {formatToman(item.originalUnitPriceToman * item.quantity)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Add-ons: each line keeps the price it was sold with. */}
                <div className="border-t border-[var(--cs-border-subtle)] pt-2">
                  {addons.length > 0 ? (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold text-violet-700 dark:text-violet-300 flex items-center gap-1">
                        <Puzzle className="w-3 h-3" />
                        افزودنی‌های این قلم ({formatNumberFa(addons.length)} مورد):
                      </span>
                      {addons.map((addon, idx) => (
                        <div
                          key={addon.addonId || idx}
                          className="flex items-center justify-between text-[11px] text-[var(--cs-text-secondary)] bg-[var(--cs-surface-deep)] rounded-xl px-2.5 py-1.5"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-violet-500 shrink-0" />
                            <span className="truncate">{addon.titleFa || 'افزودنی'}</span>
                            {addon.quantity && addon.quantity > 1 ? (
                              <span className="text-[10px] text-[var(--cs-text-muted)] font-mono">
                                × {formatNumberFa(addon.quantity)}
                              </span>
                            ) : null}
                          </span>
                          <span className="font-mono text-violet-700 dark:text-violet-300 font-bold shrink-0">
                            +{formatToman((addon.priceToman || 0) * (addon.quantity || 1))}
                          </span>
                        </div>
                      ))}
                      {item.addonsTotalPriceToman ? (
                        <div className="flex items-center justify-between text-[10px] text-[var(--cs-text-muted)] px-2.5">
                          <span>جمع افزودنی‌های این قلم</span>
                          <strong className="font-mono text-[var(--cs-text-secondary)]">
                            {formatToman(item.addonsTotalPriceToman)}
                          </strong>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-[10px] text-[var(--cs-text-muted)]">
                      افزودنی برای این قلم ثبت نشده است.
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Money breakdown */}
        <div className="bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl p-3.5 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between text-[var(--cs-text-secondary)]">
            <span>جمع کالاها (با افزودنی‌ها)</span>
            <strong className="font-mono">{formatToman(order.totalItemsPriceToman)}</strong>
          </div>
          {order.discountAmountToman > 0 && (
            <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
              <span>تخفیف{order.couponCode ? ` (کد ${order.couponCode})` : ''}</span>
              <strong className="font-mono">−{formatToman(order.discountAmountToman)}</strong>
            </div>
          )}
          <div className="flex items-center justify-between text-[var(--cs-text-secondary)]">
            <span>هزینه ارسال</span>
            <strong className="font-mono">
              {order.shippingFeeToman > 0 ? formatToman(order.shippingFeeToman) : 'رایگان / پس‌کرایه'}
            </strong>
          </div>
          {isInstallmentOrder && scheduleTotalToman > 0 && (
            <div className="flex items-center justify-between text-violet-600 dark:text-violet-400">
              <span>جمع اقساط (با سود و کارمزد)</span>
              <strong className="font-mono">{formatToman(scheduleTotalToman)}</strong>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-[var(--cs-border-subtle)] pt-1.5 text-xs">
            <span className="font-bold text-[var(--cs-text)]">مبلغ قابل پرداخت</span>
            <strong className="font-black text-violet-600 dark:text-violet-400 font-mono">
              {formatToman(order.finalPayableToman)}
            </strong>
          </div>
          {order.savedToman ? (
            <span className="block text-[10px] text-emerald-600 dark:text-emerald-400 font-bold pt-1">
              تخفیف این خرید
              {order.savedPercent ? ` (٪${formatNumberFa(order.savedPercent)})` : ''}: {formatToman(order.savedToman)}
            </span>
          ) : null}
        </div>
      </div>

      {/* Installment schedule */}
      {isInstallmentOrder && (
        <div data-store-ui="panel" className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-3xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
            <Calendar className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <span>جدول اقساط</span>
          </h2>

          <div className="space-y-2.5">
            {schedule.map((inst) => {
              const isPaid = inst.status === 'paid';
              const isUnderReview = inst.status === 'under_review' || inst.status === 'pending_review';
              const isRejected = inst.status === 'rejected';
              return (
                <div
                  key={`${inst.cartItemId || 'legacy'}-${inst.installmentNumber}`}
                  className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isPaid
                      ? 'bg-emerald-500/5 border-emerald-500/25'
                      : isUnderReview
                        ? 'bg-amber-500/5 border-amber-500/25'
                        : 'bg-[var(--cs-surface-raised)] border-[var(--cs-border-subtle)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                        isPaid
                          ? 'bg-emerald-600 text-white'
                          : isUnderReview
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'bg-violet-500/15 text-[var(--cs-text-secondary)]'
                      }`}
                    >
                      {isPaid ? <Check className="w-4 h-4" /> : formatNumberFa(inst.installmentNumber)}
                    </span>
                    <div className="min-w-0">
                      <strong className="text-xs text-[var(--cs-text)] block">{inst.title}</strong>
                      <span className="text-[11px] text-[var(--cs-text-muted)] block">
                        {isPaid
                          ? `پرداخت شده در: ${inst.paidDate || 'ثبت شده'}`
                          : `موعد سررسید: ${inst.dueDateFa || 'نامشخص'}`}
                      </span>
                      {isUnderReview && (
                        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold block mt-0.5">
                          رسید ثبت شده و در حال بررسی است؛ تا اعلام نتیجه منتظر بمانید.
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3">
                    <span className="text-xs font-bold text-violet-600 dark:text-violet-400 font-mono">
                      {formatToman(inst.amountToman)}
                    </span>

                    {inst.receiptImageUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewReceiptUrl(inst.receiptImageUrl || null)}
                        className="w-10 h-10 rounded-lg overflow-hidden border border-emerald-500/30 shrink-0"
                        title="مشاهده رسید این قسط"
                      >
                        <img src={inst.receiptImageUrl} alt="رسید قسط" className="w-full h-full object-cover" />
                      </button>
                    )}

                    {isPaid ? (
                      <span className="inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
                        <CheckCircle2 className="w-3 h-3" /> تسویه شد
                      </span>
                    ) : isUnderReview ? (
                      <span className="inline-flex items-center gap-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
                        <Clock className="w-3 h-3" /> در حال بررسی رسید
                      </span>
                    ) : canPayOrder(order) ? (
                      <button data-store-ui="primary"
                        type="button"
                        onClick={() =>
                          setPayTarget({
                            orderId: order.id,
                            installmentNumber: inst.installmentNumber,
                            cartItemId: inst.cartItemId,
                            amount: inst.amountToman,
                            vendorName: vendor.nameFa,
                            existingReceiptImage: inst.receiptImageUrl,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-bold text-[11px] transition-colors flex items-center gap-1"
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>{isRejected ? 'ارسال مجدد رسید' : 'ارسال رسید این قسط'}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Card-to-card receipt for the cash/shipping share */}
      {order.cardToCardDetails && (
        <div data-store-ui="panel" className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
              <Receipt className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>رسید کارت‌به‌کارت ({order.cardToCardDetails.vendorName || vendor.nameFa})</span>
            </h2>

            {orderReceiptUnderReview ? (
              <span className="inline-flex items-center gap-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
                <Clock className="w-3 h-3" /> در انتظار تایید ناشر — لطفاً منتظر بمانید
              </span>
            ) : canUploadOrderReceipt && owesOutsideSchedule ? (
              <button
                type="button"
                onClick={() =>
                  setPayTarget({
                    orderId: order.id,
                    amount: order.finalPayableToman,
                    vendorName: order.cardToCardDetails?.vendorName || vendor.nameFa,
                    existingReceiptImage: order.cardToCardDetails?.receiptImageUrl,
                  })
                }
                className="text-xs font-bold text-violet-600 dark:text-violet-400 hover:underline"
              >
                {order.paymentStatus === 'rejected' ? 'ارسال مجدد رسید' : 'ثبت / ویرایش فیش'}
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-[var(--cs-border-subtle)]">
              <span className="text-[10px] text-[var(--cs-text-muted)] block">
                شماره کارت {vendor.bankCardInfo.bankName}
              </span>
              <strong className="font-mono text-[var(--cs-text)] block dir-ltr">
                {vendor.bankCardInfo.cardNumber || '----'}
              </strong>
              <span className="text-[10px] text-[var(--cs-text-muted)] block mt-0.5">
                بنام {vendor.bankCardInfo.accountHolderName}
              </span>
            </div>
            <div className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-[var(--cs-border-subtle)]">
              <span className="text-[10px] text-[var(--cs-text-muted)] block">شماره شبا</span>
              <strong className="font-mono text-[var(--cs-text)] block dir-ltr truncate">
                {vendor.bankCardInfo.shebaNumber || '----'}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-3 bg-[var(--cs-surface-raised)] p-2.5 rounded-2xl border border-[var(--cs-border-subtle)]">
            {order.cardToCardDetails.receiptImageUrl ? (
              <button
                type="button"
                onClick={() => setPreviewReceiptUrl(order.cardToCardDetails?.receiptImageUrl || null)}
                className="w-14 h-14 rounded-xl overflow-hidden border border-emerald-500/30 shrink-0 group relative"
                title="مشاهده اندازه کامل رسید"
              >
                <img
                  src={order.cardToCardDetails.receiptImageUrl}
                  alt="رسید کارت‌به‌کارت"
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                  <Eye className="w-4 h-4 text-white" />
                </span>
              </button>
            ) : (
              <div className="w-14 h-14 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
                <Receipt className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              </div>
            )}
            <div className="text-[11px]">
              <strong
                className={
                  order.cardToCardDetails.receiptImageUrl
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {order.cardToCardDetails.receiptImageUrl ? 'تصویر رسید ثبت شده است' : 'تصویر رسید ثبت نشده است'}
              </strong>
              <span className="text-[var(--cs-text-muted)] block mt-0.5">
                {order.cardToCardDetails.trackingNumber
                  ? `کد پیگیری: ${order.cardToCardDetails.trackingNumber}`
                  : 'کد پیگیری ثبت نشده است.'}
              </span>
            </div>
            {order.cardToCardDetails.receiptImageUrl && (
              <a
                href={order.cardToCardDetails.receiptImageUrl}
                target="_blank"
                rel="noreferrer"
                className="ms-auto inline-flex items-center gap-1 text-[11px] font-bold text-violet-600 dark:text-violet-400 hover:underline shrink-0"
              >
                <ExternalLink className="w-3 h-3" /> تب جدید
              </a>
            )}
          </div>
        </div>
      )}

      {/* Recipient */}
      <div data-store-ui="panel" className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-3xl p-4 sm:p-5 space-y-2 text-xs">
        <h2 className="text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
          <MapPin className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          <span>تحویل‌گیرنده و آدرس</span>
        </h2>
        <div className="flex items-center gap-2 text-[var(--cs-text-secondary)]">
          <UserIcon className="w-3.5 h-3.5 text-[var(--cs-text-muted)]" />
          <span>{order.user.name || '—'}</span>
          <span className="font-mono text-[var(--cs-text-muted)]" dir="ltr">
            {order.user.phone}
          </span>
        </div>
        <p className="text-[var(--cs-text-muted)] leading-relaxed">
          {order.user.address.fullAddress
            ? `${order.user.address.province} ${order.user.address.city} — ${order.user.address.fullAddress}`
            : 'آدرسی برای این سفارش ثبت نشده است.'}
          {order.user.address.postalCode ? ` — کد پستی: ${order.user.address.postalCode}` : ''}
        </p>
        {order.notes && (
          <p className="text-[11px] text-[var(--cs-text-muted)] bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-xl p-2.5">
            یادداشت سفارش: {order.notes}
          </p>
        )}
      </div>

      {payTarget && canPayOrder(order) && (
        <ReceiptUploadModal target={payTarget} onClose={() => setPayTarget(null)} onSubmit={onSubmitReceipt} />
      )}

      {previewReceiptUrl && (
        <div
          onClick={() => setPreviewReceiptUrl(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-lg w-full bg-[var(--cs-surface)] border border-[var(--cs-border-medium)] rounded-3xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--cs-border-subtle)]">
              <span className="text-xs font-bold text-[var(--cs-text)] flex items-center gap-2">
                <Receipt className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>رسید بانکی ثبت‌شده</span>
              </span>
              <button
                onClick={() => setPreviewReceiptUrl(null)}
                className="p-1.5 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] rounded-xl hover:bg-violet-500/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto rounded-2xl border border-[var(--cs-border-subtle)]">
              <img src={previewReceiptUrl} alt="رسید بانکی" className="w-full h-auto object-contain rounded-xl" />
            </div>
          </div>
        </div>
      )}

      {/* Refresh hint for a deep-linked page */}
      {!listedOrder && fetchedOrder && (
        <button
          onClick={onBack}
          className="mx-auto flex items-center gap-1.5 text-[11px] font-bold text-[var(--cs-text-muted)] hover:text-violet-600 dark:hover:text-violet-400 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>بازگشت به فهرست کامل سفارش‌ها</span>
        </button>
      )}
    </div>
  );
};
