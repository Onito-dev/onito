import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  Camera,
  CheckCircle2,
  X,
  Eye,
  FileCheck,
  AlertCircle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ModalPortal } from './ModalPortal';

interface ReceiptImageUploaderProps {
  id?: string;
  receiptImage: string | null;
  /** Receives the PUBLIC URL of the stored receipt (or null when cleared). */
  onImageChange: (url: string | null) => void;
  label?: string;
  helperText?: string;
}

/**
 * Downscale and re-encode a phone photo in the browser before uploading.
 *
 * Receipts are photographed, so they arrive at 3–8 MB, well over the backend's
 * 5 MB ceiling. Capping the long edge at 1200 px and re-encoding as JPEG q0.85
 * keeps a receipt legible while usually landing under a few hundred kilobytes.
 */
async function compressImage(file: File): Promise<Blob> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('فایل انتخابی یک تصویر معتبر نیست.'));
      el.src = objectUrl;
    });

    const maxDimension = 1200;
    let width = img.width;
    let height = img.height;
    if (width > maxDimension || height > maxDimension) {
      if (width > height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    // No canvas (very old browser): send the original and let the backend's
    // size/format checks have the final say.
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85)
    );
    return blob ?? file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const ReceiptImageUploader: React.FC<ReceiptImageUploaderProps> = ({
  id = 'receipt-file-input',
  receiptImage,
  onImageChange,
  label = 'تصویر رسید یا اسکرین‌شات واریز کارت‌به‌کارت',
  helperText = 'عکس فیش خودپرداز، رسید همراه بانک یا اسکرین‌شات آپ/بلو/ملت را انتخاب کنید'
}) => {
  const { tokens } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /**
   * Hand the bytes to `POST /api/uploads/receipts`, which stores the file on
   * the server's disk and answers with its public URL. The receipt used to be
   * kept as a base64 data URL in the component's state and then written
   * straight into the database, which is what put whole images into
   * `receipt_image_url` — and into every API response carrying that order —
   * instead of onto the hard drive.
   */
  const uploadReceipt = async (blob: Blob, fileName: string): Promise<string> => {
    if (!tokens?.accessToken) {
      throw new Error('برای بارگذاری رسید ابتدا وارد حساب کاربری خود شوید.');
    }
    const res = await fetch('/api/uploads/receipts', {
      method: 'POST',
      headers: {
        'Content-Type': blob.type || 'image/jpeg',
        'X-File-Name': fileName,
        Authorization: `Bearer ${tokens.accessToken}`
      },
      body: blob
    });
    const body = (await res.json().catch(() => null)) as
      | { success?: boolean; data?: { url?: string }; message?: string; error?: { message?: string } }
      | null;
    const url = body?.data?.url;
    if (!res.ok || !body?.success || !url) {
      throw new Error(
        body?.message || body?.error?.message || 'بارگذاری تصویر رسید ناموفق بود.'
      );
    }
    return url;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage('لطفاً یک فایل تصویری (JPG, PNG, WebP) انتخاب کنید.');
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    // Clear the previous selection first: a failed upload must not leave a
    // stale receipt looking like the one that was just attached.
    onImageChange(null);

    void compressImage(file)
      .then((blob) => uploadReceipt(blob, file.name))
      .then((url) => onImageChange(url))
      .catch((err: unknown) => {
        setErrorMessage(
          err instanceof Error ? err.message : 'بارگذاری تصویر رسید ناموفق بود.'
        );
        if (fileInputRef.current) fileInputRef.current.value = '';
      })
      .finally(() => setIsProcessing(false));
  };

  const handleTriggerInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onImageChange(null);
    setErrorMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-[var(--cs-text-secondary)] flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
          <span>{label}</span>
        </label>
      </div>

      {/* Hidden File Input configured with mobile camera & gallery support */}
      <input
        ref={fileInputRef}
        id={id}
        type="file"
        accept="image/png, image/jpeg, image/jpg, image/webp, image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Upload Zone Card */}
      {!receiptImage ? (
        <div
          onClick={isProcessing ? undefined : handleTriggerInput}
          className={`border-2 border-dashed border-[var(--cs-border-medium)] bg-[var(--cs-surface-raised)] rounded-2xl p-4 sm:p-5 text-center transition-all group flex flex-col items-center justify-center gap-2.5 min-h-[110px] ${
            isProcessing ? 'cursor-wait' : 'cursor-pointer hover:border-violet-500/60'
          }`}
        >
          <div className="w-11 h-11 rounded-2xl bg-violet-500/10 group-hover:bg-violet-500/20 text-violet-600 dark:text-violet-400 flex items-center justify-center transition-colors">
            {isProcessing ? (
              <div className="w-5 h-5 border-2 border-violet-400 border-t-transparent rounded-full animate-spin" />
            ) : (
              <UploadCloud className="w-6 h-6 group-hover:scale-110 transition-transform" />
            )}
          </div>

          <div>
            <span className="text-xs font-bold text-[var(--cs-text)] group-hover:text-violet-600 dark:hover:text-violet-400 transition-colors block">
              {isProcessing ? 'در حال بارگذاری و ذخیرهٔ تصویر...' : 'لمس کنید تا عکس فیش را از گالری یا دوربین انتخاب کنید'}
            </span>
            <p className="text-xs text-[var(--cs-text-muted)] mt-0.5">
              {helperText}
            </p>
          </div>

          <div className="inline-flex items-center gap-2 text-xs text-[var(--cs-text-muted)] bg-black/20 px-3 py-1 rounded-full border border-[var(--cs-border-subtle)]">
            <span>سازگار با انواع گوشی‌ها (iOS و Android)</span>
          </div>
        </div>
      ) : (
        /* Image Preview Box */
        <div className="bg-[var(--cs-surface-raised)] border border-emerald-500/40 rounded-2xl p-3 flex items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-3 min-w-0">
            <div
              onClick={() => setPreviewOpen(true)}
              className="w-14 h-14 rounded-xl overflow-hidden bg-black border border-white/10 shrink-0 cursor-pointer relative group"
            >
              <img
                src={receiptImage}
                alt="رسید واریزی"
                className="w-full h-full object-cover group-hover:scale-110 transition-transform"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <Eye className="w-4 h-4 text-white" />
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">تصویر رسید روی سرور ذخیره شد</span>
              </div>
              <p className="text-xs text-[var(--cs-text-muted)] mt-0.5">
                فایل ذخیره شد و آمادهٔ بررسی توسط کارشناس ناشر است.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleTriggerInput}
              disabled={isProcessing}
              className="px-2.5 py-1.5 bg-violet-500/10 hover:bg-violet-500/15 text-[var(--cs-text-secondary)] text-xs font-bold rounded-xl border border-[var(--cs-border-subtle)] transition-colors disabled:opacity-60"
            >
              {isProcessing ? 'در حال ارسال...' : 'تغییر عکس'}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors"
              title="حذف تصویر"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {errorMessage && (
        <p className="text-xs text-rose-700 dark:text-rose-300 font-bold flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span>{errorMessage}</span>
        </p>
      )}

      {/* Fullscreen Preview Modal */}
      {previewOpen && receiptImage && (
        <ModalPortal><div
          onClick={() => setPreviewOpen(false)}
          className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="relative max-w-lg w-full bg-[var(--cs-surface)] border border-[var(--cs-border-medium)] rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--cs-border-subtle)]">
              <span className="text-xs font-bold text-[var(--cs-text)] flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>پیش‌نمایش فیش واریز</span>
              </span>
              <button
                onClick={() => setPreviewOpen(false)}
                className="p-1.5 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] rounded-xl hover:bg-violet-500/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto rounded-2xl border border-[var(--cs-border-subtle)]">
              <img src={receiptImage} alt="فیش کامل" className="w-full h-auto object-contain rounded-xl" />
            </div>
          </div>
        </div></ModalPortal>
      )}
    </div>
  );
};
