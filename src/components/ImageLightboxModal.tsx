import React, { useEffect, useState } from 'react';
import { X, ChevronRight, ChevronLeft, ZoomIn, ZoomOut, RotateCcw, Maximize2 } from 'lucide-react';
import { imageSrcSet } from '../lib/utils';
import { ModalPortal } from './ModalPortal';

interface ImageLightboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  images: string[];
  initialIndex?: number;
  title?: string;
  grayscaleImage?: string;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  isOpen,
  onClose,
  images,
  initialIndex = 0,
  title,
  grayscaleImage,
}) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoomLevel, setZoomLevel] = useState(1);

  // Sync index when initialIndex changes or modal opens
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(Math.max(0, Math.min(initialIndex, images.length - 1)));
      setZoomLevel(1);
    }
  }, [isOpen, initialIndex, images.length]);

  // Keyboard navigation & ESC close
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        handlePrev();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        handleNext();
      } else if (e.key === '+' || e.key === '=') {
        handleZoomIn();
      } else if (e.key === '-') {
        handleZoomOut();
      } else if (e.key === '0') {
        setZoomLevel(1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentIndex, images.length]);

  if (!isOpen || images.length === 0) return null;

  const currentImage = images[currentIndex] || images[0];

  const handleNext = () => {
    setZoomLevel(1);
    setCurrentIndex((prev) => (prev + 1) % images.length);
  };

  const handlePrev = () => {
    setZoomLevel(1);
    setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleZoomIn = () => {
    setZoomLevel((prev) => Math.min(3, prev + 0.3));
  };

  const handleZoomOut = () => {
    setZoomLevel((prev) => Math.max(0.7, prev - 0.3));
  };

  const handleResetZoom = () => {
    setZoomLevel(1);
  };

  return (
    <ModalPortal><div
      id="image-lightbox-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-md transition-all duration-300 select-none animate-in fade-in"
      onClick={onClose}
    >
      {/* Top Controls Bar */}
      <div
        className="absolute top-0 inset-x-0 p-4 sm:p-6 flex items-center justify-between z-10 bg-gradient-to-b from-black/80 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <div className="bg-white/10 px-3 py-1 rounded-full text-xs font-mono font-bold text-[var(--cs-white)] border border-white/10">
            {currentIndex + 1} / {images.length}
          </div>
          {title && (
            <h3 className="text-[var(--cs-white)] text-xs sm:text-sm font-bold truncate max-w-md hidden sm:block">
              {title}
            </h3>
          )}
        </div>

        {/* Zoom Controls & Close */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleZoomIn}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--cs-white)] transition-colors"
            title="بزرگ‌نمایی (+)"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            onClick={handleZoomOut}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--cs-white)] transition-colors"
            title="کوچک‌نمایی (-)"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          {zoomLevel !== 1 && (
            <button
              onClick={handleResetZoom}
              className="p-2 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 text-violet-600 dark:text-violet-400 border border-violet-500/30 transition-colors text-xs font-bold"
              title="اندازه اصلی (0)"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            id="close-lightbox-btn"
            onClick={onClose}
            className="p-2 sm:p-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 hover:text-rose-200 border border-rose-500/30 transition-colors ml-2"
            title="بستن (ESC)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Image Container */}
      <div
        className="relative w-full h-full flex items-center justify-center p-4 sm:p-16 overflow-hidden cursor-zoom-in"
        onClick={(e) => {
          e.stopPropagation();
          // Toggle zoom on image click
          setZoomLevel((prev) => (prev > 1 ? 1 : 1.8));
        }}
      >
        <img
          src={currentImage}
          alt={title || 'تصویر بزرگ‌شده'}
          className={`max-h-[85vh] max-w-[90vw] object-contain rounded-xl shadow-2xl transition-transform duration-300 ease-out ${grayscaleImage === currentImage ? 'grayscale' : ''}`}
          style={{ transform: `scale(${zoomLevel})` }}
          draggable={false}
        />
      </div>

      {/* Next & Previous Buttons (if multiple images) */}
      {images.length > 1 && (
        <>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handlePrev();
            }}
            className="absolute right-4 sm:right-8 top-1/2 -translate-y-1/2 p-3 sm:p-4 rounded-2xl bg-black/60 hover:bg-violet-600 hover:text-black text-[var(--cs-white)] border border-white/10 transition-all shadow-2xl z-10 group"
            title="تصویر قبلی"
          >
            <ChevronRight className="w-6 h-6 group-hover:scale-110 transition-transform" />
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            className="absolute left-4 sm:left-8 top-1/2 -translate-y-1/2 p-3 sm:p-4 rounded-2xl bg-black/60 hover:bg-violet-600 hover:text-black text-[var(--cs-white)] border border-white/10 transition-all shadow-2xl z-10 group"
            title="تصویر بعدی"
          >
            <ChevronLeft className="w-6 h-6 group-hover:scale-110 transition-transform" />
          </button>
        </>
      )}

      {/* Bottom Thumbnail Strip (if multiple images) */}
      {images.length > 1 && (
        <div
          className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-2 p-2 z-10 bg-gradient-to-t from-black/80 to-transparent overflow-x-auto max-w-xl mx-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {images.map((img, idx) => (
            <button
              key={idx}
              onClick={() => {
                setZoomLevel(1);
                setCurrentIndex(idx);
              }}
              aria-label={`نمایش تصویر ${idx + 1}${title ? ` — ${title}` : ''}`}
              aria-current={idx === currentIndex}
              className={`w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 transition-all bg-black/50 ${
                idx === currentIndex
                  ? 'border-violet-500 scale-105 shadow-lg shadow-violet-500/30'
                  : 'border-white/20 opacity-60 hover:opacity-100'
              }`}
            >
              <img
                src={img}
                alt={`${title || 'تصویر بزرگ‌شده'} — تصویر ${idx + 1}`}
                loading="lazy"
                decoding="async"
                width={112}
                height={112}
                srcSet={imageSrcSet(img, [112, 224])}
                sizes="56px"
                className={`w-full h-full object-cover ${grayscaleImage === img ? 'grayscale' : ''}`}
              />
            </button>
          ))}
        </div>
      )}
    </div></ModalPortal>
  );
};
