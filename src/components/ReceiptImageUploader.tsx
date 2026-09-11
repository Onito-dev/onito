import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  Camera,
  Image as ImageIcon,
  CheckCircle2,
  X,
  Sparkles,
  Eye,
  FileCheck
} from 'lucide-react';

interface ReceiptImageUploaderProps {
  id?: string;
  receiptImage: string | null;
  onImageChange: (dataUrl: string | null) => void;
  onAutoFillTest?: () => void;
  label?: string;
  helperText?: string;
}

export const ReceiptImageUploader: React.FC<ReceiptImageUploaderProps> = ({
  id = 'receipt-file-input',
  receiptImage,
  onImageChange,
  onAutoFillTest,
  label = 'تصویر رسید یا اسکرین‌شات واریز کارت‌به‌کارت',
  helperText = 'عکس فیش خودپرداز، رسید همراه بانک یا اسکرین‌شات آپ/بلو/ملت را انتخاب کنید'
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage('لطفاً یک فایل تصویری (JPG, PNG, WebP) انتخاب کنید.');
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        // Compress & resize image to safe dimensions for mobile & fast upload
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
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
          onImageChange(compressedDataUrl);
        } else {
          onImageChange(event.target?.result as string);
        }
        setIsProcessing(false);
      };
      img.onerror = () => {
        onImageChange(event.target?.result as string);
        setIsProcessing(false);
      };
      img.src = event.target?.result as string;
    };
    reader.onerror = () => {
      setErrorMessage('خطا در خواندن فایل تصویر.');
      setIsProcessing(false);
    };
    reader.readAsDataURL(file);
  };

  const handleTriggerInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onImageChange(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-gray-200 flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
          <span>{label}</span>
        </label>

        {onAutoFillTest && (
          <button
            type="button"
            onClick={onAutoFillTest}
            className="text-[11px] font-bold text-green-400 hover:text-green-300 bg-green-500/10 hover:bg-green-500/20 px-2 py-0.5 rounded-lg border border-green-500/30 flex items-center gap-1 transition-colors"
          >
            <Sparkles className="w-3 h-3" />
            <span>درج فیش تستی</span>
          </button>
        )}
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
          onClick={handleTriggerInput}
          className="cursor-pointer border-2 border-dashed border-white/20 hover:border-violet-500/60 bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-raised)] rounded-2xl p-4 sm:p-5 text-center transition-all group flex flex-col items-center justify-center gap-2.5 min-h-[110px]"
        >
          <div className="w-11 h-11 rounded-2xl bg-violet-500/10 group-hover:bg-violet-500/20 text-violet-600 dark:text-violet-400 flex items-center justify-center transition-colors">
            {isProcessing ? (
              <div className="w-5 h-5 border-2 border-violet-400 border-t-transparent rounded-full animate-spin" />
            ) : (
              <UploadCloud className="w-6 h-6 group-hover:scale-110 transition-transform" />
            )}
          </div>

          <div>
            <span className="text-xs font-bold text-white group-hover:text-violet-600 dark:hover:text-violet-400 transition-colors block">
              {isProcessing ? 'در حال بارگذاری و بهینه‌سازی تصویر...' : 'لمس کنید تا عکس فیش را از گالری یا دوربین انتخاب کنید'}
            </span>
            <p className="text-[11px] text-gray-400 mt-0.5">
              {helperText}
            </p>
          </div>

          <div className="inline-flex items-center gap-2 text-[10px] text-gray-400 bg-black/40 px-3 py-1 rounded-full border border-white/5">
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
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">تصویر رسید واریز بارگذاری شد</span>
              </div>
              <p className="text-[11px] text-gray-400 mt-0.5">
                فایل آماده ارسال و بررسی توسط کارشناس ناشر است.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleTriggerInput}
              className="px-2.5 py-1.5 bg-white/5 hover:bg-white/10 text-gray-200 text-[11px] font-bold rounded-xl border border-white/10 transition-colors"
            >
              تغییر عکس
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="p-1.5 text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors"
              title="حذف تصویر"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {errorMessage && (
        <p className="text-[11px] text-rose-400 font-bold">{errorMessage}</p>
      )}

      {/* Fullscreen Preview Modal */}
      {previewOpen && receiptImage && (
        <div
          onClick={() => setPreviewOpen(false)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="relative max-w-lg w-full bg-[var(--cs-surface)] border border-white/20 rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>پیش‌نمایش فیش واریز</span>
              </span>
              <button
                onClick={() => setPreviewOpen(false)}
                className="p-1.5 text-gray-400 hover:text-white rounded-xl hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto rounded-2xl border border-white/5">
              <img src={receiptImage} alt="فیش کامل" className="w-full h-auto object-contain rounded-xl" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
