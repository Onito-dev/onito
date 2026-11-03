import { CatalogImage } from './CatalogImage';
import React, { useState } from 'react';
import { OrderShipments } from './OrderShipments';
import {
  ClipboardList,
  CheckCircle2,
  Clock,
  AlertCircle,
  Calendar,
  CreditCard,
  Upload,
  Receipt,
  ShieldCheck,
  Package,
  Building2,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  TrendingUp,
  Check,
  Truck,
  ExternalLink,
  MapPin,
  Phone,
  User as UserIcon,
  Filter,
  Loader2,
  RefreshCw,
  Eye
} from 'lucide-react';
import { Order, InstallmentScheduleItem, User, Vendor } from '../types';
import { formatToman, formatNumberFa } from '../lib/utils';
import { resolveOrderVendor } from '../lib/order-mapper';
import { canPayOrder, isCustomerOrderVisible } from '../lib/customer-orders';
import { ReceiptUploadModal, ReceiptUploadTarget } from './ReceiptUploadModal';

interface OrdersTrackerViewProps {
  orders: Order[];
  currentUser?: User;
  appearance?: 'default' | 'preview';
  /** Vendor catalog — resolves the publisher's destination card for receipts. */
  vendors?: Vendor[];
  /** True while the order list is being read (first paint / navigation). */
  isLoadingOrders?: boolean;
  /** The list could not be read — offer a retry instead of "no orders". */
  hasOrdersError?: boolean;
  onRetryOrders?: () => void;
  /**
   * Sends the receipt to the server and resolves with what the backend decided,
   * so the dialog never announces an upload the server did not record.
   */
  onUploadReceiptForOrder: (orderId: string, receiptData: {
    receiptImageUrl: string;
    installmentNumber?: number;
    cartItemId?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  onViewOrderDetails?: (orderId: string) => void;
  onNavigateToShop?: () => void;
  onNavigateToKickstarter?: () => void;
}

export const OrdersTrackerView: React.FC<OrdersTrackerViewProps> = ({
  orders: allOrders,
  currentUser,
  appearance = 'default',
  vendors,
  isLoadingOrders = false,
  hasOrdersError = false,
  onRetryOrders,
  onUploadReceiptForOrder,
  onViewOrderDetails,
  onNavigateToShop,
  onNavigateToKickstarter
}) => {
  const orders = allOrders.filter(isCustomerOrderVisible);
  const [activeSubTab, setActiveSubTab] = useState<'installments' | 'all_orders' | 'profile'>(appearance === 'preview' ? 'all_orders' : 'installments');
  const [orderFilter, setOrderFilter] = useState<'all' | 'kickstarter' | 'cash' | 'pending_receipt'>('all');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(orders[0]?.id || null);

  // Payment / Receipt Upload Modal State
  const [selectedPayTarget, setSelectedPayTarget] = useState<ReceiptUploadTarget | null>(null);

  // Full-size preview of a receipt that is already on record.
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  // Compute Installment Aggregates
  const isInstallmentOrder = (order: Order) => Boolean(
    (order.installmentSchedule && order.installmentSchedule.length > 0)
    || (order.installmentStages && order.installmentStages.length > 0)
  );
  const installmentOrders = orders.filter(order => canPayOrder(order) && isInstallmentOrder(order));

  /**
   * What the schedule actually owes. `finalPayableToman` deliberately excludes
   * the plan's interest and per-installment fees (they live in the schedule
   * rows), so printing it as «کل مبلغ اقساطی» next to rows whose sum is larger
   * made the two totals on this page disagree.
   */
  const scheduleTotal = (order: Order) =>
    (order.installmentSchedule ?? []).reduce((sum, inst) => sum + inst.amountToman, 0);

  /**
   * True while the order still owes money OUTSIDE its schedule (cash lines +
   * shipping). Only then is the order-level receipt action meaningful: a cart
   * fully covered by its schedule keeps its receipts on the installment rows,
   * and re-uploading the same receipt at the order level would record it twice.
   */
  const owesOutsideSchedule = (order: Order) =>
    scheduleTotal(order) < order.finalPayableToman;

  /** The server takes an order-level receipt only in these two states. */
  const canUploadOrderReceipt = (order: Order) =>
    canPayOrder(order) && (order.paymentStatus === 'pending' || order.paymentStatus === 'rejected');

  let totalInstallmentsAmount = 0;
  let totalPaidAmount = 0;
  let nextDueInstallment: { order: Order; item: InstallmentScheduleItem } | null = null;
  let totalPendingCount = 0;

  for (const order of installmentOrders) {
    for (const installment of order.installmentSchedule || []) {
      totalInstallmentsAmount += installment.amountToman;
      if (installment.status === 'paid') {
        totalPaidAmount += installment.amountToman;
      } else {
        totalPendingCount++;
        // «نزدیک‌ترین قسط» must be one the customer can actually pay: a row
        // already waiting for review accepts no second receipt, so the banner
        // button on it only produced a failed upload.
        const awaitingReview =
          installment.status === 'under_review' || installment.status === 'pending_review';
        if (!awaitingReview && !nextDueInstallment) {
          nextDueInstallment = { order, item: installment };
        }
      }
    }
  }

  const remainingInstallmentAmount = Math.max(0, totalInstallmentsAmount - totalPaidAmount);
  const paidPercent = totalInstallmentsAmount > 0 ? Math.round((totalPaidAmount / totalInstallmentsAmount) * 100) : 0;

  const toggleExpand = (id: string) => {
    setExpandedOrderId(prev => prev === id ? null : id);
  };

  const handleOpenReceiptModal = (
    orderId: string,
    installmentNumber?: number,
    amount: number = 0,
    vendorName?: string,
    cartItemId?: string,
    existingReceiptImage?: string
  ) => {
    const order = orders.find(item => item.id === orderId);
    if (!order || !canPayOrder(order)) return;
    setSelectedPayTarget({
      orderId,
      installmentNumber,
      cartItemId,
      amount,
      vendorName,
      existingReceiptImage,
    });
  };

  /**
   * A receipt already on record keeps its customer: the row shows it instead of
   * an upload button, so "my receipt is gone after refresh" can never be the
   * customer's only feedback while a reviewer is looking at it.
   */
  const underReviewReceiptButton = (receiptUrl?: string) => (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex items-center gap-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
        <Clock className="w-3 h-3" /> در حال بررسی رسید
      </span>
      {receiptUrl ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setPreviewReceiptUrl(receiptUrl);
          }}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-violet-600 dark:text-violet-400 hover:underline"
        >
          <Eye className="w-3 h-3" /> مشاهده رسید
        </button>
      ) : null}
    </span>
  );

  const getPaymentStatusBadge = (status: Order['paymentStatus']) => {
    switch (status) {
      case 'verified_paid':
      case 'paid':
        return (
          <span className="inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
            <CheckCircle2 className="w-3.5 h-3.5" /> فیش تایید شده / پرداخت کامل
          </span>
        );
      case 'receipt_uploaded':
      case 'under_review':
      case 'pending_receipt':
        // `under_review` / `pending_receipt` are order states the backend and
        // older rows still carry. Without these cases the badge fell through to
        // «در انتظار تسویه یا فیش», which made an order that HAS a receipt
        // waiting for review look like nothing had been uploaded.
        return (
          <span className="inline-flex items-center gap-1 bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
            <Clock className="w-3.5 h-3.5" /> رسید در حال بررسی ناشر
          </span>
        );
      case 'installments_active':
        return (
          <span className="inline-flex items-center gap-1 bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
            <Calendar className="w-3.5 h-3.5" /> اقساط فعال
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
            <AlertCircle className="w-3.5 h-3.5" /> فیش رد شده (نیاز به بارگذاری مجدد)
          </span>
        );
      case 'refunded':
        return (
          <span className="inline-flex items-center gap-1 bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
            <AlertCircle className="w-3.5 h-3.5" /> استرداد شده
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)] border border-[var(--cs-border-subtle)] text-[11px] font-bold px-2.5 py-1 rounded-lg">
            در انتظار تسویه یا فیش
          </span>
        );
    }
  };

  const getOrderStatusBadge = (status: Order['orderStatus']) => {
    switch (status) {
      case 'in_review':
        return <span className="text-green-600 dark:text-green-400 text-xs font-semibold">بررسی مالی و تایید اولیه</span>;
      case 'processing':
        return <span className="text-purple-700 dark:text-purple-400 text-xs font-semibold">آماده‌سازی در انبار</span>;
      case 'production':
        return <span className="text-purple-600 dark:text-purple-400 text-xs font-semibold">در خط چاپ و تولید ناشر</span>;
      case 'shipped':
        return <span className="text-emerald-600 dark:text-emerald-400 text-xs font-semibold">ارسال با پست پیشتاز</span>;
      case 'delivered':
        return <span className="text-emerald-600 dark:text-emerald-400 text-xs font-semibold">تحویل داده شده</span>;
      case 'refunded':
        return <span className="text-orange-600 dark:text-orange-400 text-xs font-semibold">استرداد شده</span>;
      default:
        return <span className="text-[var(--cs-text-muted)] text-xs font-semibold">لغو شده</span>;
    }
  };

  const filteredOrders = orders.filter(order => {
    if (orderFilter === 'kickstarter') {
      return order.items.some(i => i.isKickstarter);
    }
    if (orderFilter === 'cash') {
      return !isInstallmentOrder(order);
    }
    if (orderFilter === 'pending_receipt') {
      return (
        order.paymentStatus === 'receipt_uploaded' ||
        order.paymentStatus === 'under_review' ||
        order.paymentStatus === 'pending_receipt' ||
        order.paymentStatus === 'rejected'
      );
    }
    return true;
  });

  return (
    <div data-store-page="OrdersTrackerView" className="w-full max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-6 animate-in fade-in">

      {/* Page Title & User Header */}
      <div data-store-ui="page-header" className="min-w-0 bg-gradient-to-br from-emerald-500/[0.04] to-[var(--cs-surface-deep)] border border-emerald-500/10 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-xl relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div data-store-ui="legacy-badge" className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-600 dark:text-violet-400 bg-violet-500/10 px-2.5 py-1 rounded-lg border border-violet-500/20 mb-2">
              <ClipboardList className="w-3.5 h-3.5" />
              <span data-store-ui="legacy-badge">پنل اختصاصی کاربر و پیگیری اقساط</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-[var(--cs-text)]">
              {appearance === 'preview' ? 'سفارش‌ها و اقساط' : currentUser?.displayName ? `سلام، ${currentUser.displayName}` : 'پنل سفارشات و اقساط شما'}
            </h1>
            <p className="text-xs text-[var(--cs-text-muted)] mt-1">
              مدیریت و پرداخت اقساط ماهانه، پیگیری خط تولید پیش‌خریدها و فیش‌های بانکی
            </p>
          </div>

          <div className="flex items-center gap-2">
            {onNavigateToKickstarter && (
              <button data-store-ui="primary"
                onClick={onNavigateToKickstarter}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>پیش‌خریدهای جدید</span>
              </button>
            )}
          </div>
        </div>

        {/* Tab Selection */}
        <div data-store-ui="tabs" aria-label="بخش‌های سفارش" className="flex items-center gap-2 mt-6 pt-4 border-t border-[var(--cs-border-subtle)] overflow-x-auto pb-1">
          <button
            id="tab-user-installments"
            aria-pressed={activeSubTab === 'installments'}
            onClick={() => setActiveSubTab('installments')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
              activeSubTab === 'installments'
                ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md font-black'
                : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] hover:bg-violet-500/10 border border-[var(--cs-border-subtle)]'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>مدیریت اقساط من</span>
            {totalPendingCount > 0 && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${activeSubTab === 'installments' ? 'bg-white/20 text-white' : 'bg-violet-500/20 text-violet-600 dark:text-violet-400'}`}>
                {formatNumberFa(totalPendingCount)}
              </span>
            )}
          </button>

          <button
            id="tab-user-all-orders"
            aria-pressed={activeSubTab === 'all_orders'}
            onClick={() => setActiveSubTab('all_orders')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
              activeSubTab === 'all_orders'
                ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md font-black'
                : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] hover:bg-violet-500/10 border border-[var(--cs-border-subtle)]'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>همه خریدها و پیش‌خریدها</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${activeSubTab === 'all_orders' ? 'bg-white/20 text-white' : 'bg-violet-500/15 text-[var(--cs-text-muted)]'}`}>
              {formatNumberFa(orders.length)}
            </span>
          </button>

          <button
            id="tab-user-profile"
            aria-pressed={activeSubTab === 'profile'}
            onClick={() => setActiveSubTab('profile')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
              activeSubTab === 'profile'
                ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md font-black'
                : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] hover:bg-violet-500/10 border border-[var(--cs-border-subtle)]'
            }`}
          >
            <UserIcon className="w-4 h-4" />
            <span>آدرس‌ها و اطلاعات تحویل</span>
          </button>
        </div>
      </div>

      {/* Loading / failed-to-read banners. A slow or refused /api/orders fetch
          used to fall straight through to the empty states, which is how orders
          and receipts "vanished" on refresh — the customer now sees that the
          list is still loading, or that it could not be read, plus a retry. */}
      {isLoadingOrders && (
        <div className="flex items-center gap-2 bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-2xl px-4 py-3 text-xs text-[var(--cs-text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin text-violet-600 dark:text-violet-400" />
          <span>در حال دریافت سفارش‌ها از سرور…</span>
        </div>
      )}

      {!isLoadingOrders && hasOrdersError && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-rose-500/10 border border-rose-500/25 rounded-2xl px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          <span className="flex items-center gap-2 font-bold">
            <AlertCircle className="w-4 h-4" />
            <span>فهرست سفارش‌ها از سرور خوانده نشد؛ داده‌های نمایش‌داده‌شده ممکن است قدیمی باشند.</span>
          </span>
          {onRetryOrders && (
            <button
              type="button"
              onClick={onRetryOrders}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 px-3 py-1.5 font-bold hover:bg-rose-500/25 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تلاش دوباره</span>
            </button>
          )}
        </div>
      )}

      {/* SUB-TAB 1: DEDICATED INSTALLMENTS DASHBOARD */}
      {activeSubTab === 'installments' && (
        <div className="space-y-6 animate-in fade-in">

          {/* Summary Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] p-4 rounded-2xl">
              <span className="text-[11px] text-[var(--cs-text-muted)] block mb-1">مجموع کل تعهد اقساطی</span>
              <div className="text-lg font-black text-[var(--cs-text)]">{formatToman(totalInstallmentsAmount)}</div>
              <div className="w-full bg-[var(--cs-surface-raised)] h-1.5 rounded-full mt-2 overflow-hidden">
                <div className="bg-violet-600 h-full rounded-full transition-all" style={{ width: `${paidPercent}%` }} />
              </div>
              <span className="text-[10px] text-[var(--cs-text-muted)] mt-1 block">{formatNumberFa(paidPercent)}٪ پرداخت شده</span>
            </div>

            <div className="bg-[var(--cs-surface-deep)] border border-emerald-500/20 p-4 rounded-2xl bg-emerald-500/[0.02]">
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 block mb-1">مبلغ تسویه شده تاکنون</span>
              <div className="text-lg font-black text-emerald-600 dark:text-emerald-400">{formatToman(totalPaidAmount)}</div>
              <span className="text-[10px] text-[var(--cs-text-muted)] mt-1 block">تایید شده توسط بخش مالی</span>
            </div>

            <div className="bg-[var(--cs-surface-deep)] border border-violet-500/20 p-4 rounded-2xl bg-violet-500/[0.02]">
              <span className="text-[11px] text-violet-600 dark:text-violet-400 block mb-1">مانده اقساط در نوبت</span>
              <div className="text-lg font-black text-violet-600 dark:text-violet-400">{formatToman(remainingInstallmentAmount)}</div>
              <span className="text-[10px] text-[var(--cs-text-muted)] mt-1 block">{formatNumberFa(totalPendingCount)} قسط باقیمانده</span>
            </div>
          </div>

          {/* Next Due Alert Banner */}
          {nextDueInstallment && (
            <div className="bg-gradient-to-r from-purple-500/10 dark:from-purple-950/40 via-[var(--cs-surface-raised)] to-[var(--cs-surface-deep)] border border-violet-500/30 p-4 sm:p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
                  <span className="text-xs font-bold text-violet-600 dark:text-violet-400">نزدیک‌ترین قسط سررسید شده:</span>
                  <span className="text-xs font-bold text-[var(--cs-text)] font-mono">سفارش {nextDueInstallment.order.orderNumber}</span>
                </div>
                <h3 className="text-sm font-bold text-[var(--cs-text)]">
                  {nextDueInstallment.item.title} ({nextDueInstallment.order.items[0]?.gameTitleFa})
                </h3>
                <div className="text-xs text-[var(--cs-text-muted)] flex items-center gap-3">
                  <span>موعد سررسید: <strong className="text-violet-600 dark:text-violet-300">{nextDueInstallment.item.dueDateFa}</strong></span>
                  <span>•</span>
                  <span>مبلغ قسط: <strong className="text-[var(--cs-text)] font-bold">{formatToman(nextDueInstallment.item.amountToman)}</strong></span>
                </div>
              </div>

              <button data-store-ui="primary"
                id="btn-pay-next-due"
                onClick={() => handleOpenReceiptModal(
                  nextDueInstallment!.order.id,
                  nextDueInstallment!.item.installmentNumber,
                  nextDueInstallment!.item.amountToman,
                  nextDueInstallment!.order.items[0]?.vendorName,
                  nextDueInstallment!.item.cartItemId,
                  nextDueInstallment!.item.receiptImageUrl
                )}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-black text-xs transition-colors flex items-center justify-center gap-1.5 shadow-lg shadow-violet-500/20"
              >
                <CreditCard className="w-4 h-4" />
                <span>واریز کارت‌به‌کارت و ثبت فیش</span>
              </button>
            </div>
          )}

          {/* Active Installment Orders List */}
          {isLoadingOrders || hasOrdersError ? null : installmentOrders.length === 0 ? (
            <div className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-2xl p-8 text-center space-y-2">
              <Calendar className="w-10 h-10 text-[var(--cs-text-muted)] mx-auto" />
              <h4 className="text-sm font-bold text-[var(--cs-text)]">شما در حال حاضر سفارش اقساطی فعالی ندارید</h4>
              <p className="text-xs text-[var(--cs-text-muted)]">می‌توانید بازی‌های مورد نظر خود را به صورت ۲، ۳ یا ۴ قسطه از فروشگاه یا پیش‌خریدهای کیک‌استارتر تهیه کنید.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-[var(--cs-text-muted)]">جزئیات اقساط تفکیک‌شده به ازای هر سفارش:</h3>

              {installmentOrders.map(order => (
                <div key={order.id} className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-2xl overflow-hidden shadow-lg">
                  {/* Order Header */}
                  <div className="p-4 bg-[var(--cs-surface-raised)] border-b border-[var(--cs-border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <CatalogImage
                        src={order.items[0]?.coverImage}
                        alt={order.items[0]?.gameTitleFa}
                        className="w-10 h-10 rounded-xl object-cover border border-[var(--cs-border-subtle)]"
                      />
                      <div>
                        <h4 className="text-xs font-bold text-[var(--cs-text)]">{order.items[0]?.gameTitleFa}</h4>
                        <span className="text-[11px] text-[var(--cs-text-muted)]">کد سفارش: {order.orderNumber} • ناشر: {order.items[0]?.vendorName}</span>
                      </div>
                    </div>

                    <div className="text-left sm:text-right">
                      <span className="text-[10px] text-[var(--cs-text-muted)] block">کل مبلغ اقساطی (با سود و کارمزد):</span>
                      <strong className="text-sm text-violet-600 dark:text-violet-400 font-bold">{formatToman(scheduleTotal(order) || order.finalPayableToman)}</strong>
                    </div>
                  </div>

                  {/* Schedule Rows */}
                  <div className="p-4 space-y-2.5">
                    {order.installmentSchedule?.map(inst => {
                      const isPaid = inst.status === 'paid';
                      const isUnderReview = inst.status === 'under_review' || inst.status === 'pending_review';
                      const isRejected = inst.status === 'rejected';
                      return (
                        <div
                          key={`${inst.cartItemId || 'legacy'}-${inst.installmentNumber}`}
                          className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                            isPaid
                              ? 'bg-emerald-500/10 dark:bg-emerald-950/15 border-emerald-500/20 text-[var(--cs-text-secondary)]'
                              : 'bg-[var(--cs-surface-raised)] border-[var(--cs-border-subtle)] text-[var(--cs-text-secondary)] hover:border-[var(--cs-border-subtle)]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                              isPaid ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-violet-500/15 text-[var(--cs-text-secondary)]'
                            }`}>
                              {formatNumberFa(inst.installmentNumber)}
                            </span>
                            <div>
                              <strong className="text-xs text-[var(--cs-text)] block">{inst.title}</strong>
                              <span className="text-[11px] text-[var(--cs-text-muted)]">
                                {isPaid ? `پرداخت شده در: ${inst.paidDate || 'ثبت شده'}` : `موعد سررسید: ${inst.dueDateFa}`}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--cs-border-subtle)]">
                            <span className="text-xs font-bold text-violet-600 dark:text-violet-400 font-mono">{formatToman(inst.amountToman)}</span>

                            {isPaid ? (
                              <span className="inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
                                <Check className="w-3 h-3" /> تسویه شد
                              </span>
                            ) : isUnderReview ? (
                              /* A receipt is already waiting for review — the server
                                 refuses a second one, so offering the button only
                                 produced a failed upload. The receipt itself stays
                                 visible so it never looks lost after a refresh. */
                              underReviewReceiptButton(inst.receiptImageUrl)
                            ) : (
                              <button data-store-ui="primary"
                                onClick={() => handleOpenReceiptModal(order.id, inst.installmentNumber, inst.amountToman, order.items[0]?.vendorName, inst.cartItemId, inst.receiptImageUrl)}
                                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-bold text-[11px] transition-colors flex items-center gap-1 shadow-sm"
                              >
                                <span>{isRejected ? 'ارسال مجدد رسید' : 'واریز / ارسال رسید'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

        </div>
      )}

      {/* SUB-TAB 2: ALL ORDERS & PRE-ORDERS */}
      {activeSubTab === 'all_orders' && (
        <div className="space-y-4 animate-in fade-in">

          {/* Order Filter Bar */}
          <div data-store-ui="filters" aria-label="فیلتر سفارش‌ها" className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
            <span className="text-[var(--cs-text-muted)] text-[11px] flex items-center gap-1 shrink-0"><Filter className="w-3 h-3" /> فیلتر:</span>
            <button
              onClick={() => setOrderFilter('all')} aria-pressed={orderFilter === 'all'}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all shrink-0 ${orderFilter === 'all' ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm' : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'}`}
            >
              همه ({formatNumberFa(orders.length)})
            </button>
            <button
              onClick={() => setOrderFilter('kickstarter')} aria-pressed={orderFilter === 'kickstarter'}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all shrink-0 ${orderFilter === 'kickstarter' ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white' : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'}`}
            >
              پیش‌خریدهای کیک‌استارتر
            </button>
            <button
              onClick={() => setOrderFilter('cash')} aria-pressed={orderFilter === 'cash'}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all shrink-0 ${orderFilter === 'cash' ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm' : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'}`}
            >
              خریدهای نقدی
            </button>
            <button
              onClick={() => setOrderFilter('pending_receipt')} aria-pressed={orderFilter === 'pending_receipt'}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all shrink-0 ${orderFilter === 'pending_receipt' ? 'bg-green-500 text-black' : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'}`}
            >
              در انتظار فیش
            </button>
          </div>

          {isLoadingOrders || hasOrdersError ? null : filteredOrders.length === 0 ? (
            <div className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-2xl p-8 text-center space-y-2">
              <Package className="w-10 h-10 text-[var(--cs-text-muted)] mx-auto" />
              <h4 className="text-sm font-bold text-[var(--cs-text)]">سفارشی با این فیلتر یافت نشد</h4>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map(order => {
                const isExpanded = expandedOrderId === order.id;

                return (
                  <div
                    key={order.id}
                    id={`order-accordion-${order.id}`}
                    data-store-ui="order-card"
                    className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-2xl overflow-hidden shadow-lg transition-all"
                  >
                    {/* Header bar */}
                    <button type="button" data-store-ui="order-toggle"
                      aria-expanded={isExpanded} aria-controls={`order-content-${order.id}`}
                      aria-label={`سفارش ${order.orderNumber}، ${isExpanded ? 'بستن' : 'نمایش'} جزئیات`}
                      onClick={() => toggleExpand(order.id)}
                      className="p-4 sm:p-5 bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-raised)] cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)]"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-xs sm:text-sm font-bold text-[var(--cs-text)] font-mono">
                            سفارش {order.orderNumber}
                          </strong>
                          {getPaymentStatusBadge(order.paymentStatus)}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--cs-text-muted)]">
                          <span>{order.createdAtFa}</span>
                          <span>•</span>
                          <span>وضعیت: {getOrderStatusBadge(order.orderStatus)}</span>
                          {order.items.some(i => i.isKickstarter) && (
                            <span className="bg-violet-500/20 text-violet-600 dark:text-violet-400 text-[10px] px-1.5 py-0.5 rounded font-bold">
                              🔥 پیش‌خرید کیک‌استارتر
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4">
                        {/* The discount the order was SOLD with, read from its own
                            snapshot — an admin editing the product later cannot
                            change what this order saved. */}
                        {order.savedToman ? (
                          <div className="text-right sm:text-left">
                            <span className="text-[10px] text-[var(--cs-text-muted)] block">
                              تخفیف این خرید{order.savedPercent ? ` (٪${formatNumberFa(order.savedPercent)})` : ''}:
                            </span>
                            <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono">
                              +{formatToman(order.savedToman)}
                            </span>
                          </div>
                        ) : null}
                        {order.cashbackEarnedToman ? (
                          <div className="text-right sm:text-left">
                            <span className="text-[10px] text-[var(--cs-text-muted)] block">کش‌بک این سفارش:</span>
                            <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono">
                              +{formatToman(order.cashbackEarnedToman)}
                            </span>
                          </div>
                        ) : null}
                        <div className="text-right sm:text-left">
                          <span className="text-[10px] text-[var(--cs-text-muted)] block">مبلغ کل فاکتور:</span>
                          <span className="text-sm sm:text-base font-black text-violet-600 dark:text-violet-400 font-mono">
                            {formatToman(order.finalPayableToman)}
                          </span>
                        </div>

                        <span aria-hidden="true" className="p-1.5 rounded-lg bg-violet-500/10 text-[var(--cs-text-secondary)]">
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </span>
                      </div>
                    </button>

                    {/* Accordion Body */}
                    {isExpanded && (
                      <div id={`order-content-${order.id}`} className="p-4 sm:p-6 space-y-5 animate-in fade-in">

                        {/* Order Items */}
                        <div className="space-y-2">
                          <span className="text-[11px] font-bold text-[var(--cs-text-muted)] block">اقلام خریداری شده:</span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {order.items.map(item => (
                              <div key={item.id} className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-[var(--cs-border-subtle)] flex items-center gap-3">
                                <CatalogImage src={item.coverImage} alt={item.gameTitleFa} className="w-12 h-12 rounded-lg object-cover border border-[var(--cs-border-subtle)] shrink-0" />
                                <div className="overflow-hidden text-xs">
                                  <h5 className="font-bold text-[var(--cs-text)] truncate">{item.gameTitleFa}</h5>
                                  {item.editionName && <span className="text-xs text-[var(--cs-text-secondary)] block">نسخه: {item.editionName}</span>}
                                  {item.tierTitle && <span className="text-[10px] text-violet-600 dark:text-violet-400 block">⭐ {item.tierTitle}</span>}
                                  <span className="text-[10px] text-[var(--cs-text-muted)] block">ناشر: {item.vendorName}</span>
                                  {item.shippingMethodName && (
                                    <span className="text-[10px] text-[var(--cs-text-secondary)] block">ارسال: {item.shippingMethodName}</span>
                                  )}
                                  <span className="text-[var(--cs-text-secondary)] font-bold text-[11px] block mt-0.5">
                                    {formatNumberFa(item.quantity)} عدد × {formatToman(item.unitPriceToman)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Production / Shipping Timeline for Kickstarter */}
                        <OrderShipments shipments={order.shipments} />

                        {order.items.some(i => i.isKickstarter) && (
                          <div className="bg-[var(--cs-surface-raised)] p-4 rounded-xl border border-[var(--cs-border-subtle)] space-y-2">
                            <span className="text-xs font-bold text-violet-600 dark:text-violet-400 flex items-center gap-1">
                              <Truck className="w-3.5 h-3.5" /> وضعیت خط تولید و تحویل پیش‌خرید
                            </span>
                            <p className="text-[11px] text-[var(--cs-text-muted)]">
                              این پروژه در مرحله تولید اختصاصی توسط ناشر قرار دارد و به‌روزرسانی‌های پیشرفت برای شما ایمیل/پیامک خواهد شد.
                            </p>
                          </div>
                        )}

                        {/* Card to card receipt view / action */}
                        {order.paymentMethod === 'card_to_card' && order.cardToCardDetails && (
                          <div className="bg-[var(--cs-surface-raised)] p-4 rounded-xl border border-[var(--cs-border-subtle)] space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[var(--cs-text-secondary)] flex items-center gap-1.5">
                                <Receipt className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                                <span>رسید کارت‌به‌کارت مستقیم به حساب ناشر ({order.cardToCardDetails.vendorName})</span>
                              </span>
                              {/* While a receipt is waiting for review there is
                                  nothing to upload: the server refuses a second
                                  order-level receipt, and showing the button only
                                  produced a failed attempt. The customer waits. */}
                              {order.paymentStatus === 'receipt_uploaded' ||
                              order.paymentStatus === 'under_review' ||
                              order.paymentStatus === 'pending_receipt' ? (
                                <span className="inline-flex items-center gap-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[11px] font-bold px-2.5 py-1 rounded-lg">
                                  <Clock className="w-3 h-3" /> در انتظار تایید ناشر — لطفاً منتظر بمانید
                                </span>
                              ) : canUploadOrderReceipt(order) && owesOutsideSchedule(order) ? (
                                <button
                                  onClick={() => handleOpenReceiptModal(order.id, undefined, order.finalPayableToman, order.cardToCardDetails?.vendorName, undefined, order.cardToCardDetails?.receiptImageUrl)}
                                  className="text-xs text-violet-600 dark:text-violet-400 font-bold hover:underline"
                                >
                                  {order.paymentStatus === 'rejected' ? 'ارسال مجدد رسید' : 'ثبت / ویرایش فیش'}
                                </button>
                              ) : null}
                            </div>

                            <div className="flex items-center gap-3 bg-[var(--cs-surface-deep)] p-2.5 rounded-xl border border-[var(--cs-border-subtle)]">
                              {order.cardToCardDetails.receiptImageUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewReceiptUrl(order.cardToCardDetails?.receiptImageUrl || null)}
                                  className="relative group shrink-0"
                                  title="مشاهده اندازه کامل رسید"
                                >
                                  <img
                                    src={order.cardToCardDetails.receiptImageUrl}
                                    alt="تصویر رسید کارت‌به‌کارت"
                                    className="w-14 h-14 rounded-lg object-cover border border-emerald-500/30"
                                  />
                                  <span className="absolute inset-0 rounded-lg bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                    <Eye className="w-4 h-4 text-white" />
                                  </span>
                                </button>
                              ) : (
                                <div className="w-14 h-14 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center">
                                  <Receipt className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                                </div>
                              )}
                              <div className="text-[11px]">
                                <strong className={order.cardToCardDetails.receiptImageUrl ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                                  {order.cardToCardDetails.receiptImageUrl ? 'تصویر رسید ثبت شده' : 'تصویر رسید ثبت نشده'}
                                </strong>
                                <span className="text-[var(--cs-text-muted)] block mt-0.5">رسید برای بررسی مالی ملاک پرداخت است.</span>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                              <div className="bg-[var(--cs-surface-deep)] p-2 rounded-lg border border-[var(--cs-border-subtle)]">
                                <span className="text-[10px] text-[var(--cs-text-muted)] block">کد پیگیری تکمیلی:</span>
                                <strong className="text-[var(--cs-text)] font-mono text-[11px]">{order.cardToCardDetails.trackingNumber || '---'}</strong>
                              </div>
                              <div className="bg-[var(--cs-surface-deep)] p-2 rounded-lg border border-[var(--cs-border-subtle)]">
                                <span className="text-[10px] text-[var(--cs-text-muted)] block">۴ رقم آخر کارت:</span>
                                <strong className="text-[var(--cs-text)] font-mono text-[11px]">{order.cardToCardDetails.senderCardLast4 || '---'}</strong>
                              </div>
                              <div className="bg-[var(--cs-surface-deep)] p-2 rounded-lg border border-[var(--cs-border-subtle)]">
                                <span className="text-[10px] text-[var(--cs-text-muted)] block">کارت مقصد:</span>
                                <strong className="text-violet-600 dark:text-violet-400 font-mono text-[11px] block">{resolveOrderVendor(order, vendors).bankCardInfo.cardNumber || '---'}</strong>
                              </div>
                              <div className="bg-[var(--cs-surface-deep)] p-2 rounded-lg border border-[var(--cs-border-subtle)]">
                                <span className="text-[10px] text-[var(--cs-text-muted)] block">زمان واریز:</span>
                                <strong className="text-[var(--cs-text)] text-[11px]">{order.cardToCardDetails.depositTime || 'امروز'}</strong>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Receiver Info */}
                        <div className="p-3 bg-[var(--cs-surface-raised)] rounded-xl border border-[var(--cs-border-subtle)] text-[11px] text-[var(--cs-text-muted)] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <span>گیرنده: <strong className="text-[var(--cs-text-secondary)]">{order.user.name} ({order.user.phone})</strong></span>
                          <span>آدرس: <strong className="text-[var(--cs-text-secondary)]">{order.user.address.fullAddress}</strong></span>
                        </div>

                        {/* The full invoice — items, their add-ons, the schedule and
                            every receipt — lives on its own page, so the customer
                            can read (and link to) one order without the accordion. */}
                        {onViewOrderDetails && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-[var(--cs-text-muted)]">
                              فاکتور کامل، ریز اقلام، افزودنی‌ها و رسیدهای بانکی در صفحه جزئیات سفارش.
                            </span>
                            <button
                              id={`order-details-${order.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onViewOrderDetails(order.id);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500/10 border border-violet-500/30 px-3.5 py-2 text-[11px] font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>مشاهده جزئیات سفارش و آیتم‌های اضافی</span>
                            </button>
                          </div>
                        )}

                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

      {/* SUB-TAB 3: USER PROFILE & ADDRESSES */}
      {activeSubTab === 'profile' && (
        <div className="space-y-6 animate-in fade-in">
          <div className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>مشخصات حساب کاربری</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-[var(--cs-border-subtle)]">
                <span className="text-[10px] text-[var(--cs-text-muted)] block mb-1">نام و نام خانوادگی:</span>
                <strong className="text-[var(--cs-text)]">{currentUser?.displayName || 'آرمان نژادفلاح'}</strong>
              </div>
              <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-[var(--cs-border-subtle)]">
                <span className="text-[10px] text-[var(--cs-text-muted)] block mb-1">شماره تلفن همراه (جهت پیامک):</span>
                <strong className="text-[var(--cs-text)] font-mono">{currentUser?.phone || '۰۹۱۲۳۴۵۶۷۸۹'}</strong>
              </div>
              <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-[var(--cs-border-subtle)]">
                <span className="text-[10px] text-[var(--cs-text-muted)] block mb-1">اتصال به حساب کاربری:</span>
                <strong className="text-emerald-600 dark:text-emerald-400 font-mono">احراز هویت پیامکی فعال</strong>
              </div>
            </div>
          </div>

          <div className="bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>آدرس‌های ذخیره شده جهت ارسال سفارشات</span>
              </h3>
            </div>

            <div className="space-y-3">
              {(currentUser?.addresses || []).map(addr => (
                <div key={addr.id} className="bg-[var(--cs-surface-raised)] p-4 rounded-xl border border-[var(--cs-border-subtle)] text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <strong className="text-[var(--cs-text)] font-bold">
                      {addr.title || addr.recipientName || addr.receiverName || 'آدرس تحویل'}
                    </strong>
                    {addr.isDefault && (
                      <span className="text-[10px] bg-violet-500/10 text-violet-600 dark:text-violet-400 px-2 py-0.5 rounded font-bold">پیش‌فرض</span>
                    )}
                  </div>
                  <p className="text-[var(--cs-text-secondary)]">
                    {addr.province ? `${addr.province}، ${addr.city}، ` : ''}{addr.fullAddress}
                  </p>
                  <div className="flex items-center gap-4 text-[var(--cs-text-muted)] text-[11px] pt-1">
                    <span>کد پستی: <strong className="text-[var(--cs-text-secondary)] font-mono">{addr.postalCode}</strong></span>
                    <span>تحویل‌گیرنده: <strong className="text-[var(--cs-text-secondary)]">{addr.recipientName || addr.receiverName || '-'}</strong></span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* POPUP MODAL: Upload Receipt or Pay Installment */}
      {selectedPayTarget && orders.some(order =>
        order.id === selectedPayTarget.orderId && canPayOrder(order)) && (
        <ReceiptUploadModal
          target={selectedPayTarget}
          onClose={() => setSelectedPayTarget(null)}
          onSubmit={onUploadReceiptForOrder}
        />
      )}

      {/* Full-size view of a receipt that is already recorded. */}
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
                ✕
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto rounded-2xl border border-[var(--cs-border-subtle)]">
              <img src={previewReceiptUrl} alt="رسید بانکی" className="w-full h-auto object-contain rounded-xl" />
            </div>
            <a
              href={previewReceiptUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-violet-600 dark:text-violet-400 hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>باز کردن تصویر در تب جدید</span>
            </a>
          </div>
        </div>
      )}

    </div>
  );
};
