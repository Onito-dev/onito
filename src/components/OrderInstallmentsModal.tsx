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
  ShoppingBag
} from 'lucide-react';
import { Order, User, InstallmentStage } from '../types';
import { formatToman, formatNumberFa } from '../lib/utils';
import { ReceiptImageUploader } from './ReceiptImageUploader';

interface OrderInstallmentsModalProps {
  order: Order;
  user: User;
  onClose: () => void;
  onUploadReceipt?: (orderId: string, stageNumber: number, receiptData: { imageUrl: string; trackingCode?: string; senderCardLast4?: string; notes?: string }) => void;
  onUpdateOrder?: (updatedOrder: Order) => void;
}

export const OrderInstallmentsModal: React.FC<OrderInstallmentsModalProps> = ({
  order,
  user,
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

  // Identify the vendor for this order
  const firstItem = order.items[0];
  const vendor = {
    nameFa: order.cardToCardDetails?.vendorName || firstItem?.vendorName || 'فروشگاه',
    bankCardInfo: {
      bankName: order.cardToCardDetails?.bankName || 'بانک',
      cardNumber: order.cardToCardDetails?.cardNumber || '----',
      shebaNumber: order.cardToCardDetails?.shebaNumber || '----',
      accountHolderName: order.cardToCardDetails?.accountHolder || firstItem?.vendorName || 'فروشگاه',
    }
  };

  // Normalize installment stages
  const stages: InstallmentStage[] = order.installmentStages && order.installmentStages.length > 0
    ? order.installmentStages
    : (order.installmentSchedule && order.installmentSchedule.length > 0
      ? order.installmentSchedule.map(s => ({
        stageNumber: s.installmentNumber,
        stageName: s.title || `قسط شماره ${formatNumberFa(s.installmentNumber)}`,
        percentage: Math.round((s.amountToman / (order.finalPayableToman || order.totalAmountToman || 1)) * 100),
        amountToman: s.amountToman,
        dueDateDescription: s.dueDateFa,
        status: s.status === 'paid' ? 'paid' : (s.status === 'under_review' ? 'under_review' : 'pending'),
        paidDate: s.paidDate,
        trackingCode: s.trackingCode,
        receiptImageUrl: s.receiptImageUrl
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

  const handleSampleReceipt = () => {
    setReceiptImage('https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80');
  };

  const handleSubmitReceipt = (e: React.FormEvent, stageNumber: number) => {
    e.preventDefault();
    if (!receiptImage) {
      alert('لطفاً تصویر رسید کارت‌به‌کارت را آپلود کنید.');
      return;
    }

    setIsSubmittingReceipt(true);

    const imageUrl = receiptImage;

    setTimeout(() => {
      // Update local stages
      const updatedStages = stages.map(st => {
        if (st.stageNumber === stageNumber) {
          return {
            ...st,
            status: 'under_review' as const,
            receiptImageUrl: imageUrl,
            paidDate: 'امروز (در حال بررسی فیش)'
          };
        }
        return st;
      });

      const updatedOrder: Order = {
        ...order,
        installmentStages: updatedStages,
        status: 'receipt_uploaded',
        paymentStatus: 'pending_receipt'
      };

      if (onUploadReceipt) {
        onUploadReceipt(order.id, stageNumber, {
          imageUrl,
          notes: receiptNotes.trim()
        });
      }

      if (onUpdateOrder) {
        onUpdateOrder(updatedOrder);
      }

      setIsSubmittingReceipt(false);
      setActiveStageForPayment(null);
      setSuccessMessage(`رسید قسط شماره ${formatNumberFa(stageNumber)} با موفقیت ثبت شد و جهت تایید به ناشر ارسال گردید.`);

      setTimeout(() => {
        setSuccessMessage(null);
      }, 3500);
    }, 600);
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
            مبالغ اقساط را مستقیماً به شماره کارت فروشنده واریز کرده و سپس تصویر رسید را در بخش زیر ثبت کنید؛ شماره پیگیری فقط اطلاعات تکمیلی است.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
            {/* Card Number */}
            <div className="bg-[var(--cs-surface)] p-3 rounded-2xl border border-[var(--cs-border-subtle)] flex items-center justify-between">
              <div>
                <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">شماره کارت {vendor.bankCardInfo.bankName}:</span>
                <span className="text-[var(--cs-text)] font-mono font-black tracking-widest text-sm block dir-ltr mt-0.5">
                  {vendor.bankCardInfo.cardNumber}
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
                  {vendor.bankCardInfo.shebaNumber}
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

                  {/* Details when paid or under review */}
                  {(isPaid || isUnderReview) && stage.trackingCode && (
                    <div className="text-[11px] text-[var(--cs-text-secondary)] bg-[var(--cs-surface)] p-2.5 rounded-xl border border-[var(--cs-border-subtle)] flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono">کد رهگیری: <strong className="text-[var(--cs-text)]">{stage.trackingCode}</strong></span>
                      {stage.paidDate && <span>تاریخ ثبت: <strong className="text-[var(--cs-text)]">{stage.paidDate}</strong></span>}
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
                            <button
                              type="button"
                              onClick={handleSampleReceipt}
                              className="text-[10px] text-purple-700 dark:text-purple-300 hover:underline bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20 font-bold"
                            >
                              + درج نمونه فیش تستی
                            </button>
                          </div>

                          {/* Receipt image upload with mobile camera & gallery support */}
                          <ReceiptImageUploader
                            id={`receipt-stage-${stage.stageNumber}`}
                            receiptImage={receiptImage}
                            onImageChange={(img) => setReceiptImage(img)}
                            onAutoFillTest={handleSampleReceipt}
                            label="تصویر رسید یا اسکرین‌شات واریز به کارت ناشر"
                          />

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
                              disabled={isSubmittingReceipt}
                              className="bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white font-black px-5 py-2 rounded-xl text-xs transition-colors flex items-center gap-1.5 disabled:opacity-50"
                            >
                              {isSubmittingReceipt ? (
                                <span>در حال ثبت فیش...</span>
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
          <span>پرداخت‌ها تماماً به صورت کارت به کارت مستقیم به حساب ناشران انجام می‌پذیرد.</span>
          <button
            onClick={onClose}
            className="text-[var(--cs-text-secondary)] hover:text-purple-600 dark:hover:text-purple-400 font-bold transition-colors"
          >
            بستن پنجره
          </button>
        </div>

      </div>
    </div>
  );
};
