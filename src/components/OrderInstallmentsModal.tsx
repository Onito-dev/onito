import React, { useState } from 'react';
import {
  X,
  Calendar,
  CreditCard,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  UploadCloud,
  Building2,
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  Receipt,
  FileCheck,
  Smartphone,
  Puzzle,
  ShoppingBag,
  Loader2
} from 'lucide-react';
import { Order, User, InstallmentStage, Vendor } from '../types';
import { formatToman, formatNumberFa } from '../lib/utils';
import { resolveOrderVendor } from '../lib/order-mapper';
import { canPayOrder } from '../lib/customer-orders';
import { ReceiptImageUploader } from './ReceiptImageUploader';

interface OrderInstallmentsModalProps {
  order: Order;
  user: User;
  /**
   * The storefront vendor catalog. The backend order rows carry NO banking
   * data, so the publisher's card can only be resolved here by the order line's
   * publisher — without it the installment payment box shows a placeholder.
   */
  vendors?: Vendor[];
  onClose: () => void;
  /**
   * Sends the installment receipt to the server and resolves with what the
   * backend decided. It MUST be awaited: this modal used to mark the stage
   * under review locally (a 600 ms `setTimeout`) and announce success while no
   * request was ever sent, which is why the receipt vanished on the next
   * refresh.
   */
  onUploadReceipt?: (orderId: string, stageNumber: number, receiptData: { imageUrl: string; trackingCode?: string; senderCardLast4?: string; notes?: string }) => Promise<{ ok: boolean; message: string }>;
  onUpdateOrder?: (updatedOrder: Order) => void;
}

export const OrderInstallmentsModal: React.FC<OrderInstallmentsModalProps> = ({
  order,
  user,
  vendors,
  onClose,
  onUploadReceipt,
  onUpdateOrder
}) => {
  const [activeStageForPayment, setActiveStageForPayment] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Receipt upload form states — card-to-card needs ONLY the receipt image.
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [receiptNotes, setReceiptNotes] = useState('');
  const [isSubmittingReceipt, setIsSubmittingReceipt] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  if (!canPayOrder(order)) return null;

  // Identify the vendor for this order. The order snapshot itself has no
  // banking fields (see `resolveOrderVendor`), so the publisher's real card is
  // resolved from the vendor catalog — reading it from `cardToCardDetails`
  // alone rendered «----» for every installment payment.
  const firstItem = order.items[0];
  const vendor = resolveOrderVendor(order, vendors);

  // Normalize installment stages
  const stages: InstallmentStage[] = order.installmentStages && order.installmentStages.length > 0
    ? order.installmentStages
    : (order.installmentSchedule && order.installmentSchedule.length > 0
      ? order.installmentSchedule.map(s => ({
        id: s.id,
        cartItemId: s.cartItemId,
        stageNumber: s.installmentNumber,
        stageName: s.title || `قسط شماره ${formatNumberFa(s.installmentNumber)}`,
        percentage: Math.round((s.amountToman / (order.finalPayableToman || order.totalAmountToman || 1)) * 100),
        amountToman: s.amountToman,
        dueDateDescription: s.dueDateFa,
        // `pending_review` is the same waiting state as `under_review`, and a
        // REJECTED receipt must go back to payable — otherwise the customer has
        // no way to send a corrected one from here.
        status: s.status === 'paid'
          ? 'paid'
          : (s.status === 'under_review' || s.status === 'pending_review'
            ? 'under_review'
            : 'pending'),
        paidDate: s.paidDate,
        trackingCode: s.trackingCode,
        receiptImageUrl: s.receiptImageUrl || s.receiptUrl
      }))
      : [
        {
          stageNumber: 1,
          stageName: 'قسط اول (پیش‌پرداخت ۵۰٪)',
          percentage: 50,
          amountToman: Math.round((order.finalPayableToman || order.totalAmountToman || 4800000) * 0.5),
          dueDateDescription: 'زمان ثبت سفارش (امروز)',
          status: order.paymentStatus === 'paid' ? 'paid' : 'pending'
        },
        {
          stageNumber: 2,
          stageName: 'قسط دوم (تسویه ۵۰٪)',
          percentage: 50,
          amountToman: Math.round((order.finalPayableToman || order.totalAmountToman || 4800000) * 0.5),
          dueDateDescription: '۳۰ روز پس از ثبت سفارش',
          status: 'pending'
        }
      ]
    );

  const totalPayable = order.finalPayableToman || order.totalAmountToman || 0;
  const paidStages = stages.filter(s => s.status === 'paid');
  const totalPaid = paidStages.reduce((sum, s) => sum + (s.amountToman || 0), 0);
  const remainingAmount = Math.max(0, totalPayable - totalPaid);

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  // The "insert a sample receipt" shortcut is gone on purpose: it filled a real
  // payment form with a stock photo, so a publisher could review a receipt that
  // was never transferred.

  /**
   * Submit the receipt through the SERVER and only report what it confirmed.
   *
   * The submit button shows a spinner while the request is in flight, a refusal
   * keeps the form open with the backend's own message, and success is only
   * announced once the payment row exists — so nothing here can "disappear" on
   * the next refresh.
   */
  const handleSubmitReceipt = async (e: React.FormEvent, stageNumber: number) => {
    e.preventDefault();
    if (!canPayOrder(order)) return;
    if (isSubmittingReceipt) return;
    if (!receiptImage) {
      setSubmitError('لطفاً تصویر رسید کارت‌به‌کارت را آپلود کنید.');
      return;
    }

    setSubmitError(null);
    setIsSubmittingReceipt(true);
    try {
      if (!onUploadReceipt) {
        setSubmitError('ثبت رسید در این صفحه فعال نیست؛ لطفاً از صفحه «سفارش‌ها» رسید را ارسال کنید.');
        return;
      }

      const result = await onUploadReceipt(order.id, stageNumber, {
        imageUrl: receiptImage,
        notes: receiptNotes.trim(),
      });

      if (!result.ok) {
        setSubmitError(result.message);
        return;
      }

      if (onUpdateOrder) {
        onUpdateOrder({
          ...order,
          installmentStages: stages.map((st) =>
            st.stageNumber === stageNumber
              ? { ...st, status: 'under_review' as const, receiptImageUrl: receiptImage, paidDate: 'امروز (در حال بررسی فیش)' }
              : st
          ),
        });
      }

      setActiveStageForPayment(null);
      setReceiptImage(null);
      setReceiptNotes('');
      setSuccessMessage(
        `رسید قسط شماره ${formatNumberFa(stageNumber)} ثبت شد و در حال بررسی است؛ ارسال مجدد لازم نیست.`
      );
      setTimeout(() => setSuccessMessage(null), 6000);
    } finally {
      setIsSubmittingReceipt(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in">
      <div className="bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl max-w-2xl w-full p-5 sm:p-7 shadow-2xl space-y-6 my-auto max-h-[92vh] overflow-y-auto">

        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[var(--cs-border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-purple-500/15 border border-purple-500/30 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[var(--cs-text)] flex items-center gap-2">
                <span>مدیریت و پرداخت اقساط</span>
                <span className="text-xs bg-purple-500/15 text-purple-700 dark:text-purple-300 font-mono px-2.5 py-0.5 rounded-full border border-purple-500/30 font-bold">
                  سفارش #{order.orderNumber}
                </span>
              </h2>
              <p className="text-xs text-[var(--cs-text-muted)] mt-0.5">
                {firstItem?.gameTitleFa || firstItem?.titleFa || 'بازی رومیزی پیش‌خرید شده'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] flex items-center justify-center border border-[var(--cs-border-subtle)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Success Alert Banner */}
        {successMessage && (
          <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 p-4 rounded-2xl text-xs flex items-center gap-3 animate-in fade-in">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 dark:text-emerald-400 shrink-0" />
            <span className="font-bold leading-relaxed">{successMessage}</span>
          </div>
        )}

        {/* Financial Progress Summary */}
        <div className="bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl p-4 grid grid-cols-3 gap-2 text-center text-xs">
          <div>
            <span className="text-[11px] text-[var(--cs-text-muted)] block mb-1 font-medium">مبلغ کل فاکتور</span>
            <strong className="text-[var(--cs-text)] font-mono font-bold text-sm block">
              {formatToman(totalPayable)}
            </strong>
          </div>
          <div className="border-r border-l border-[var(--cs-border-subtle)]">
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 block mb-1 font-medium">پرداخت شده</span>
            <strong className="text-emerald-600 dark:text-emerald-400 font-mono font-bold text-sm block">
              {formatToman(totalPaid)}
            </strong>
          </div>
          <div>
            <span className="text-[11px] text-purple-700 dark:text-purple-400 block mb-1 font-medium">مانده اقساط</span>
            <strong className="text-purple-700 dark:text-purple-400 font-mono font-bold text-sm block">
              {formatToman(remainingAmount)}
            </strong>
          </div>
        </div>

        {/* Order Items & Addons Breakdown */}
        {order.items && order.items.length > 0 && (
          <div className="bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-[var(--cs-text-secondary)] border-b border-[var(--cs-border-subtle)] pb-2">
              <span className="flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                اقلام و افزودنی‌های سفارش
              </span>
              <span className="text-[11px] text-[var(--cs-text-muted)] font-normal">
                {formatNumberFa(order.items.length)} قلم کالا
              </span>
            </div>

            <div className="divide-y divide-[var(--cs-border-subtle)] space-y-2">
              {order.items.map((item, idx) => {
                const itemTitle = item.gameTitleFa || item.titleFa || 'کالای پیش‌خرید شده';
                const addons = item.selectedAddons || [];

                return (
                  <div key={item.id || idx} className="pt-2 first:pt-0 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--cs-text)] flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-purple-600"></span>
                        {itemTitle}
                        <span className="text-[var(--cs-text-muted)] font-mono text-[11px]">
                          × {formatNumberFa(item.quantity || 1)}
                        </span>
                      </span>
                      <span className="font-mono font-semibold text-[var(--cs-text)]">
                        {formatToman(item.unitPriceToman * (item.quantity || 1))}
                      </span>
                    </div>

                    {/* Addons List */}
                    {addons.length > 0 && (
                      <div className="mr-3 ps-2.5 border-r-2 border-purple-500/30 space-y-1 my-1">
                        <span className="text-[10px] text-purple-700 dark:text-purple-300 font-bold block mb-0.5">
                          افزودنی‌های انتخاب‌شده:
                        </span>
                        {addons.map((addon, aIdx) => (
                          <div key={addon.addonId || aIdx} className="flex items-center justify-between text-[11px] text-[var(--cs-text-secondary)]">
                            <span className="flex items-center gap-1">
                              <Puzzle className="w-3 h-3 text-purple-600 dark:text-purple-400 shrink-0" />
                              {addon.titleFa}
                            </span>
                            <span className="font-mono text-purple-700 dark:text-purple-300 text-[10px] dir-ltr font-semibold">
                              +{formatToman(addon.priceToman)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Vendor Direct Card-to-Card Box */}
        <div className="bg-purple-500/[0.05] border border-purple-500/20 rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span className="text-xs font-black text-purple-700 dark:text-purple-300">
                حساب مستقیم فروشنده / ناشر ({vendor.nameFa})
              </span>
            </div>
            <span className="text-[10px] bg-purple-500/15 text-purple-700 dark:text-purple-300 font-bold px-2 py-0.5 rounded-full border border-purple-500/30">
              واریز مستقیم کارت‌به‌کارت
            </span>
          </div>

          <p className="text-[11px] text-[var(--cs-text-muted)] leading-relaxed">
            مبلغ قسط را به کارت فروشنده واریز کنید و تصویر رسید را در بخش زیر ثبت کنید.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
            {/* Card Number */}
            <div className="bg-[var(--cs-surface)] p-3 rounded-2xl border border-[var(--cs-border-subtle)] flex items-center justify-between">
              <div>
                <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">شماره کارت {vendor.bankCardInfo.bankName}:</span>
                <span className="text-[var(--cs-text)] font-mono font-black tracking-widest text-sm block dir-ltr mt-0.5">
                  {vendor.bankCardInfo.cardNumber || '----'}
                </span>
                <span className="text-[10px] text-[var(--cs-text-muted)] block mt-0.5">
                  بنام: {vendor.bankCardInfo.accountHolderName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(vendor.bankCardInfo.cardNumber.replace(/-/g, ''), 'card')}
                className="bg-[var(--cs-surface-raised)] hover:bg-purple-600 hover:text-white text-[var(--cs-text-secondary)] border border-[var(--cs-border-subtle)] p-2 rounded-xl text-xs transition-colors flex items-center gap-1 shrink-0"
                title="کپی شماره کارت"
              >
                {copiedKey === 'card' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>

            {/* Sheba Number */}
            <div className="bg-[var(--cs-surface)] p-3 rounded-2xl border border-[var(--cs-border-subtle)] flex items-center justify-between">
              <div className="overflow-hidden">
                <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">شماره شبا (پایا / ساتنا):</span>
                <span className="text-[var(--cs-text)] font-mono font-bold text-xs truncate block dir-ltr mt-0.5">
                  {vendor.bankCardInfo.shebaNumber || '----'}
                </span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium block mt-0.5">
                  کارت به کارت — بدون هزینهٔ واسطه
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(vendor.bankCardInfo.shebaNumber, 'sheba')}
                className="bg-[var(--cs-surface-raised)] hover:bg-purple-600 hover:text-white text-[var(--cs-text-secondary)] border border-[var(--cs-border-subtle)] p-2 rounded-xl text-xs transition-colors flex items-center gap-1 shrink-0"
                title="کپی شماره شبا"
              >
                {copiedKey === 'sheba' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Installment Stages List */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-[var(--cs-text-secondary)] flex items-center gap-2">
            <Receipt className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            <span>جدول زمان‌بندی و پرداخت اقساط</span>
          </h3>

          <div className="space-y-3">
            {stages.map((stage) => {
              const isPaid = stage.status === 'paid';
              const isUnderReview = stage.status === 'under_review';
              const isFormOpen = activeStageForPayment === stage.stageNumber;

              return (
                <div
                  key={stage.stageNumber}
                  className={`rounded-2xl border transition-all p-4 space-y-3 ${isPaid
                      ? 'bg-emerald-500/5 border-emerald-500/25'
                      : (isUnderReview
                        ? 'bg-purple-500/5 border-purple-500/25'
                        : 'bg-[var(--cs-surface-raised)] border-[var(--cs-border-subtle)]')
                    }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-xl font-bold text-xs flex items-center justify-center ${isPaid ? 'bg-emerald-600 text-white' : (isUnderReview ? 'bg-purple-600 text-white' : 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30')
                        }`}>
                        {isPaid ? <Check className="w-4 h-4 stroke-[3]" /> : formatNumberFa(stage.stageNumber)}
                      </div>
                      <div>
                        <strong className="text-xs sm:text-sm font-bold text-[var(--cs-text)] block">
                          {stage.stageName}
                        </strong>
                        <span className="text-[11px] text-[var(--cs-text-muted)] flex items-center gap-1.5 mt-0.5">
                          <Clock className="w-3 h-3 text-[var(--cs-text-muted)]" />
                          <span>موعد پرداخت: {stage.dueDateDescription}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-sm font-black font-mono text-purple-700 dark:text-purple-400">
                        {formatToman(stage.amountToman || 0)}
                      </span>

                      {/* Status Badge */}
                      {isPaid ? (
                        <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>پرداخت شد</span>
                        </span>
                      ) : isUnderReview ? (
                        <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 animate-spin" />
                          <span>فیش در حال بررسی</span>
                        </span>
                      ) : (
                        <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
                          پرداخت نشده
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Details when paid or under review. An under-review receipt
                      stays visible (and says the customer must wait) instead of
                      leaving the row looking empty until a reviewer decides. */}
                  {(isPaid || isUnderReview) && (stage.trackingCode || stage.receiptImageUrl || isUnderReview) && (
                    <div className="text-[11px] text-[var(--cs-text-secondary)] bg-[var(--cs-surface)] p-2.5 rounded-xl border border-[var(--cs-border-subtle)] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {stage.receiptImageUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewReceiptUrl(stage.receiptImageUrl || null)}
                            className="w-10 h-10 rounded-lg overflow-hidden border border-emerald-500/30 shrink-0"
                            title="مشاهده رسید ثبت‌شده"
                          >
                            <img src={stage.receiptImageUrl} alt="رسید قسط" className="w-full h-full object-cover" />
                          </button>
                        )}
                        <div className="space-y-0.5">
                          {isUnderReview && (
                            <span className="block font-bold text-amber-600 dark:text-amber-400">
                              رسید ثبت شده و در حال بررسی است؛ تا اعلام نتیجه منتظر بمانید.
                            </span>
                          )}
                          {stage.trackingCode && (
                            <span className="font-mono">کد رهگیری: <strong className="text-[var(--cs-text)]">{stage.trackingCode}</strong></span>
                          )}
                          {stage.paidDate && <span>تاریخ ثبت: <strong className="text-[var(--cs-text)]">{stage.paidDate}</strong></span>}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Actions for pending stages */}
                  {!isPaid && !isUnderReview && (
                    <div className="pt-2 border-t border-[var(--cs-border-subtle)] space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Direct Card-to-Card Receipt Upload */}
                        <button
                          type="button"
                          onClick={() => setActiveStageForPayment(isFormOpen ? null : stage.stageNumber)}
                          className="bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white font-black px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-purple-900/25 transition-transform active:scale-95"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>واریز کارت به کارت مستقیم (ثبت فیش)</span>
                        </button>
                      </div>

                      {/* Inline Card-to-Card Receipt Form */}
                      {isFormOpen && (
                        <form
                          onSubmit={(e) => handleSubmitReceipt(e, stage.stageNumber)}
                          className="bg-[var(--cs-surface)] border border-purple-500/30 p-4 rounded-2xl space-y-3.5 animate-in fade-in"
                        >
                          <div className="flex items-center justify-between border-b border-[var(--cs-border-subtle)] pb-2">
                            <span className="text-xs font-bold text-purple-700 dark:text-purple-300">
                              ثبت مشخصات واریز کارت به کارت قسط {formatNumberFa(stage.stageNumber)} ({formatToman(stage.amountToman || 0)})
                            </span>
                          </div>

                          {/* Receipt image upload with mobile camera & gallery support */}
                          <ReceiptImageUploader
                            id={`receipt-stage-${stage.stageNumber}`}
                            receiptImage={receiptImage}
                            onImageChange={(img) => {
                              setReceiptImage(img);
                              if (img) setSubmitError(null);
                            }}
                            label="تصویر رسید یا اسکرین‌شات واریز به کارت ناشر"
                          />

                          {submitError && (
                            <p className="text-[11px] text-rose-700 dark:text-rose-300 font-bold flex items-start gap-1.5 bg-rose-500/10 border border-rose-500/20 rounded-xl p-2.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
                              <span>{submitError}</span>
                            </p>
                          )}

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setActiveStageForPayment(null)}
                              className="px-3 py-2 rounded-xl text-xs text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] transition-colors"
                            >
                              انصراف
                            </button>
                            <button
                              type="submit"
                              disabled={isSubmittingReceipt || !receiptImage}
                              className="bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white font-black px-5 py-2 rounded-xl text-xs transition-colors flex items-center gap-1.5 disabled:opacity-50"
                            >
                              {isSubmittingReceipt ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>در حال ارسال رسید...</span>
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="w-4 h-4" />
                                  <span>ارسال فیش واریز برای ناشر</span>
                                </>
                              )}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                </div>
              );
            })}
          </div>
        </div>

        {/* Footer info */}
        <div className="border-t border-[var(--cs-border-subtle)] pt-3 flex items-center justify-between text-[11px] text-[var(--cs-text-muted)]">
          <span>پرداخت‌ها فقط کارت‌به‌کارت به حساب ناشر انجام می‌شود.</span>
          <button
            onClick={onClose}
            className="text-[var(--cs-text-secondary)] hover:text-purple-600 dark:hover:text-purple-400 font-bold transition-colors"
          >
            بستن پنجره
          </button>
        </div>

      </div>

      {/* Full-size view of a receipt already on record. */}
      {previewReceiptUrl && (
        <div
          onClick={() => setPreviewReceiptUrl(null)}
          className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-lg w-full bg-[var(--cs-surface)] border border-[var(--cs-border-medium)] rounded-3xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--cs-border-subtle)]">
              <span className="text-xs font-bold text-[var(--cs-text)] flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>رسید ثبت‌شدهٔ قسط</span>
              </span>
              <button
                onClick={() => setPreviewReceiptUrl(null)}
                className="p-1.5 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] rounded-xl hover:bg-purple-500/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto rounded-2xl border border-[var(--cs-border-subtle)]">
              <img src={previewReceiptUrl} alt="رسید قسط" className="w-full h-auto object-contain rounded-xl" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
