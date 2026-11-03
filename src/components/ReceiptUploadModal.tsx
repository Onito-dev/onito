import React, { useState } from 'react';
import { Receipt, AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { formatToman, formatNumberFa } from '../lib/utils';
import { ReceiptImageUploader } from './ReceiptImageUploader';
import { ModalPortal } from './ModalPortal';

/** What the dialog is collecting a receipt for. */
export interface ReceiptUploadTarget {
  orderId: string;
  /** When set, the receipt belongs to this installment of the order. */
  installmentNumber?: number;
  cartItemId?: string;
  /** Amount shown to the customer — the server re-checks it either way. */
  amount: number;
  vendorName?: string;
  /** A previously uploaded receipt, so re-uploading shows what is on record. */
  existingReceiptImage?: string;
}

interface ReceiptUploadModalProps {
  target: ReceiptUploadTarget;
  onClose: () => void;
  /**
   * The real submission. Resolves only once the SERVER answered, so the dialog
   * can keep itself open with the server's own message on failure instead of
   * closing on an upload that never landed.
   */
  onSubmit: (
    orderId: string,
    data: { receiptImageUrl: string; installmentNumber?: number; cartItemId?: string }
  ) => Promise<{ ok: boolean; message: string }>;
}

/**
 * One shared card-to-card receipt dialog. Both the orders tracker and the
 * order detail page use it, so the upload behaves identically everywhere:
 * a spinner while the request is in flight, the server's message when it is
 * refused, and success only after the backend recorded the payment.
 */
export const ReceiptUploadModal: React.FC<ReceiptUploadModalProps> = ({
  target,
  onClose,
  onSubmit,
}) => {
  const [receiptImage, setReceiptImage] = useState<string>(target.existingReceiptImage || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (isSubmitting) return;
    if (!receiptImage) {
      setErrorMessage('لطفاً تصویر رسید کارت‌به‌کارت را آپلود کنید.');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const result = await onSubmit(target.orderId, {
        receiptImageUrl: receiptImage,
        installmentNumber: target.installmentNumber,
        cartItemId: target.cartItemId,
      });
      if (!result.ok) {
        // Stay open: an upload the server refused must not look saved.
        setErrorMessage(result.message);
        return;
      }
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal><div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
      <div className="bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-3xl p-5 sm:p-6 max-w-md w-full max-h-full overflow-y-auto space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--cs-border-subtle)] pb-3">
          <h3 className="text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
            <Receipt className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <span>
              {target.installmentNumber
                ? `پرداخت قسط شماره ${formatNumberFa(target.installmentNumber)}`
                : 'ثبت فیش واریز بانکی'}
            </span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] text-xs disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        {target.amount > 0 && (
          <div className="bg-violet-500/10 border border-violet-500/20 p-3 rounded-xl flex items-center justify-between text-xs">
            <span className="text-[var(--cs-text-secondary)]">مبلغ واریزی:</span>
            <strong className="text-violet-600 dark:text-violet-400 font-black text-sm">
              {formatToman(target.amount)}
            </strong>
          </div>
        )}

        <p className="text-xs text-[var(--cs-text-muted)]">
          پس از انتقال وجه به کارت ناشر ({target.vendorName || 'تولیدکننده'})، تصویر فیش واریزی را انتخاب کنید. رسید شما پس از ثبت، تا زمان بررسی توسط ناشر قابل ویرایش نیست.
        </p>

        <div className="space-y-3 text-xs">
          <ReceiptImageUploader
            receiptImage={receiptImage}
            onImageChange={(image) => {
              setReceiptImage(image || '');
              if (image) setErrorMessage(null);
            }}
            label="تصویر رسید یا اسکرین‌شات واریز"
          />
        </div>

        {errorMessage && (
          <p className="text-[11px] text-rose-700 dark:text-rose-300 font-bold flex items-start gap-1.5 bg-rose-500/10 border border-rose-500/20 rounded-xl p-2.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
            <span>{errorMessage}</span>
          </p>
        )}

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 bg-[var(--cs-surface-raised)] hover:bg-violet-500/10 text-[var(--cs-text-secondary)] py-2.5 rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
          >
            انصراف
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting || !receiptImage}
            className="flex-1 bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white py-2.5 rounded-xl text-xs font-black shadow-lg shadow-violet-500/20 transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>در حال ارسال رسید...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>تایید و ثبت فیش</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div></ModalPortal>
  );
};
