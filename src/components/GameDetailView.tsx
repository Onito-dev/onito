import React, { useState } from 'react';
import {
  Users,
  Clock,
  Layers,
  Star,
  ShoppingCart,
  Check,
  ChevronRight,
  Building2,
  Box,
  Share2,
  Flame,
  Award,
  PackageCheck,
  ZoomIn,
  Sparkles,
  ArrowRight
} from 'lucide-react';
import { BoardGame, GameEdition } from '../types';
import { formatToman, getComplexityLabel, formatNumberFa } from '../lib/utils';
import { ImageLightboxModal } from './ImageLightboxModal';

interface GameDetailViewProps {
  game: BoardGame;
  onBack: () => void;
  onAddToCart: (game: BoardGame, selectedEdition?: GameEdition) => void;
  onOpenSleeveAdvisor?: (game: BoardGame) => void;
  onViewVendor: (vendorId: string) => void;
  onViewCampaign?: (campaignId: string) => void;
}

export const GameDetailView: React.FC<GameDetailViewProps> = ({
  game,
  onBack,
  onAddToCart,
  onViewVendor,
  onViewCampaign
}) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [selectedEdition, setSelectedEdition] = useState<GameEdition>(game.editions[0]);
  const [copiedLink, setCopiedLink] = useState(false);

  const complexity = getComplexityLabel(game.complexityWeight);
  const currentPrice = game.priceToman + (selectedEdition?.priceModifierToman || 0);

  const galleryImages = [
    game.images.cover,
    game.images.box3D,
    ...(game.images.gallery || [])
  ].filter(Boolean) as string[];

  const activeImage = galleryImages[selectedImageIndex] || game.images.cover;

  const handleShare = () => {
    navigator.clipboard?.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleBuy = () => {
    onAddToCart(game, selectedEdition);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-in fade-in">

      {/* Lightbox Modal for Image Zoom */}
      <ImageLightboxModal
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        images={galleryImages}
        initialIndex={selectedImageIndex}
        title={game.titleFa}
      />

      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-4">
        <button
          id="game-detail-back-btn"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-gray-400 hover:text-lime-400 transition-colors bg-[var(--cs-surface)] px-3.5 py-2 rounded-xl border border-white/10"
        >
          <ChevronRight className="w-4 h-4" />
          <span>بازگشت به فروشگاه</span>
        </button>

        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 min-w-0">
          {game.vendor && (
            <button
              onClick={() => onViewVendor(game.vendorId)}
              className="flex items-center gap-2 text-xs text-gray-300 hover:text-lime-400 bg-[var(--cs-surface)] px-3 py-1.5 rounded-xl border border-white/10 transition-colors"
            >
              <Building2 className="w-3.5 h-3.5 text-lime-400" />
              <span>ناشر: {game.vendor.nameFa}</span>
            </button>
          )}

          <button
            onClick={handleShare}
            className="flex items-center gap-1.5 text-xs text-gray-300 hover:text-white bg-[var(--cs-surface)] px-3 py-1.5 rounded-xl border border-white/10 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{copiedLink ? 'لینک کپی شد!' : 'اشتراک‌گذاری'}</span>
          </button>
        </div>
      </div>

      {/* Main Product Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

        {/* Right 5 Columns (Image Gallery & Zoom) */}
        <div className="lg:col-span-5 space-y-4">
          <div
            onClick={() => setIsLightboxOpen(true)}
            className="relative aspect-square rounded-3xl overflow-hidden bg-[var(--cs-surface)] border border-white/10 shadow-2xl p-4 flex items-center justify-center cursor-zoom-in group"
          >
            <img
              src={activeImage}
              alt={game.titleFa}
              className="max-h-full max-w-full object-contain drop-shadow-2xl rounded-xl group-hover:scale-105 transition-all duration-300"
            />

            {/* Zoom Badge */}
            <div className="absolute top-4 left-4 bg-black/70 backdrop-blur-md text-[var(--cs-white)] text-xs font-bold px-3 py-1.5 rounded-full border border-white/20 flex items-center gap-1.5 opacity-90 group-hover:opacity-100 transition-opacity">
              <ZoomIn className="w-3.5 h-3.5 text-lime-400" />
              <span>بزرگ‌نمایی تصویر</span>
            </div>

            {game.isKickstarter && (
              <div className="absolute top-4 right-4 bg-lime-500 text-black text-xs font-black px-3 py-1 rounded-full shadow-lg flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" />
                <span>پروژه کیک‌استارتر</span>
              </div>
            )}
          </div>

          {/* Gallery Thumbnails */}
          {galleryImages.length > 1 && (
            <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-thin">
              {galleryImages.map((img, i) => (
                <button
                  key={i}
                  onClick={() => setSelectedImageIndex(i)}
                  onDoubleClick={() => setIsLightboxOpen(true)}
                  className={`w-20 h-20 rounded-2xl overflow-hidden border-2 shrink-0 bg-[var(--cs-surface)] transition-all ${
                    selectedImageIndex === i
                      ? 'border-lime-500 scale-95 shadow-md shadow-lime-500/20'
                      : 'border-white/10 opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={img} alt="Thumbnail" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {/* Publisher Card Box */}
          <div
            onClick={() => onViewVendor(game.vendorId)}
            className="bg-[var(--cs-surface)] hover:bg-[var(--cs-surface-raised)] p-4 rounded-2xl border border-white/5 cursor-pointer transition-all flex items-center justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[var(--cs-surface-high)] border border-white/10 overflow-hidden flex items-center justify-center">
                {game.vendor?.logo ? (
                  <img src={game.vendor.logo} alt={game.vendor.nameFa} className="w-full h-full object-cover" />
                ) : (
                  <Building2 className="w-6 h-6 text-lime-400" />
                )}
              </div>
              <div>
                <span className="text-[11px] text-gray-400 block">ناشر و تولیدکننده:</span>
                <strong className="text-sm text-white group-hover:text-lime-400 transition-colors">
                  {game.vendor?.nameFa || 'استودیو بازی‌سازی'}
                </strong>
              </div>
            </div>
            <span className="text-xs text-lime-400 font-bold flex items-center gap-1 group-hover:-translate-x-1 transition-transform">
              پروفایل ناشر
              <ChevronRight className="w-3.5 h-3.5 rotate-180" />
            </span>
          </div>

        </div>

        {/* Left 7 Columns (Details, Specs, Editions, Direct Buy CTA) */}
        <div className="lg:col-span-7 space-y-6">

          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="bg-lime-500/10 text-lime-400 border border-lime-500/20 text-xs font-bold px-2.5 py-1 rounded-lg">
                سال چاپ: {game.yearPublished}
              </span>
              {game.bggRank && (
                <span className="bg-[var(--cs-surface-raised)] text-gray-300 text-xs font-bold px-2.5 py-1 rounded-lg border border-white/10">
                  رتبه در BGG: #{game.bggRank}
                </span>
              )}
            </div>

            <h1 className="min-w-0 text-2xl sm:text-3xl font-black text-white leading-tight">
              {game.titleFa}
            </h1>
            <p className="text-sm text-gray-400 font-mono mt-1">
              {game.titleEn}
            </p>
          </div>

          {/* BGG Technical Spec Sheet Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[var(--cs-surface)] p-4 rounded-2xl border border-white/5">
            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-white/5 text-center">
              <Users className="w-4 h-4 text-lime-400 mx-auto mb-1" />
              <span className="text-[10px] text-gray-400 block">تعداد بازیکن</span>
              <strong className="text-xs text-white">{game.minPlayers} الی {game.maxPlayers} نفر</strong>
              <span className="text-[9px] text-lime-400/80 block mt-0.5 font-medium">بهترین: {game.bestPlayerCount}</span>
            </div>

            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-white/5 text-center">
              <Clock className="w-4 h-4 text-green-400 mx-auto mb-1" />
              <span className="text-[10px] text-gray-400 block">مدت زمان بازی</span>
              <strong className="text-xs text-white">{game.minPlaytime}-{game.maxPlaytime} دقیقه</strong>
              <span className="text-[9px] text-gray-400 block mt-0.5">رده سنی: +{game.minAge} سال</span>
            </div>

            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-white/5 text-center">
              <Layers className="w-4 h-4 text-emerald-400 mx-auto mb-1" />
              <span className="text-[10px] text-gray-400 block">درجه سختی</span>
              <strong className="text-xs text-emerald-400">{game.complexityWeight.toFixed(2)} از ۵</strong>
              <span className="text-[9px] text-gray-400 block mt-0.5 truncate">{complexity.label}</span>
            </div>

            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-white/5 text-center">
              <Star className="w-4 h-4 text-green-400 fill-green-400 mx-auto mb-1" />
              <span className="text-[10px] text-gray-400 block">امتیاز کاربران</span>
              <strong className="text-xs text-white">{game.rating.toFixed(1)} / ۱۰</strong>
              <span className="text-[9px] text-gray-400 block mt-0.5">({formatNumberFa(game.reviewsCount)} نظر)</span>
            </div>
          </div>

          {/* Editions Selector (نسخه‌های مختلف) */}
          {game.editions.length > 0 && (
            <div className="space-y-3">
              <span className="text-xs font-bold text-gray-300 block">انتخاب ویرایش / نسخه بازی:</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {game.editions.map((ed) => (
                  <button
                    key={ed.id}
                    onClick={() => setSelectedEdition(ed)}
                    className={`p-3.5 rounded-2xl border text-right transition-all flex flex-col justify-between ${
                      selectedEdition.id === ed.id
                        ? 'bg-lime-500/15 border-lime-500 text-lime-300 shadow-md'
                        : 'bg-[var(--cs-surface)] border-white/5 text-gray-300 hover:border-white/20'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <strong className="text-xs sm:text-sm text-white font-bold">{ed.name}</strong>
                        {selectedEdition.id === ed.id && <Check className="w-4 h-4 text-lime-400" />}
                      </div>
                      <p className="text-[11px] text-gray-400">ناشر: {ed.publisher} ({ed.language})</p>
                    </div>

                    {ed.priceModifierToman > 0 && (
                      <span className="text-xs font-bold text-lime-400 mt-2 font-mono">
                        + {formatToman(ed.priceModifierToman)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Pricing & Add to Cart Action */}
          <div className="bg-gradient-to-br from-sky-500/[0.04] to-[var(--cs-surface)] p-5 rounded-3xl border border-sky-500/10 space-y-4">
            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-xs text-gray-400 block">مبلغ نهایی سفارش:</span>
                <div className="text-2xl sm:text-3xl font-black text-lime-400 font-mono mt-0.5">
                  {formatToman(currentPrice)}
                </div>
              </div>

              <div className="text-left text-xs text-gray-400">
                <span>وضعیت: </span>
                <strong className="text-emerald-400 font-bold">
                  {game.inStock ? `موجود در انبار (${formatNumberFa(game.stockCount)} عدد)` : 'پیش‌خرید کیک‌استارتر'}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                id="add-game-to-cart-btn"
                onClick={handleBuy}
                className="w-full bg-gradient-to-r from-sky-600 to-sky-500 hover:from-sky-500 hover:to-sky-400 text-white font-black py-3.5 px-6 rounded-2xl shadow-xl shadow-sky-950/40 text-sm transition-transform active:scale-98 flex items-center justify-center gap-2"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>افزودن به سبد خرید</span>
              </button>

              {game.isKickstarter && game.campaignId && onViewCampaign && (
                <button
                  onClick={() => onViewCampaign(game.campaignId!)}
                  className="w-full bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-lime-400 font-bold py-3.5 px-4 rounded-2xl border border-lime-500/30 text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <Flame className="w-4 h-4" />
                  <span>مشاهده کمپین کیک‌استارتر</span>
                </button>
              )}
            </div>
          </div>

          {/* Mechanisms & Categories Tags */}
          <div className="space-y-3 pt-2">
            <span className="text-xs font-bold text-gray-400 block">مکانیزم‌ها و دسته‌بندی‌های BGG:</span>
            <div className="flex flex-wrap gap-1.5">
              {game.mechanisms.map((mech, i) => (
                <span key={i} className="bg-[var(--cs-surface)] text-gray-300 text-xs px-2.5 py-1 rounded-lg border border-white/5">
                  ⚙️ {mech}
                </span>
              ))}
              {game.categories.map((cat, i) => (
                <span key={i} className="bg-lime-500/10 text-lime-300 text-xs px-2.5 py-1 rounded-lg border border-lime-500/20">
                  🏷️ {cat}
                </span>
              ))}
            </div>
          </div>

        </div>

      </div>

      {/* Description & Contents */}
      <div className="bg-[var(--cs-surface)] border border-white/5 rounded-3xl p-6 sm:p-8 space-y-6">
        <div>
          <h3 className="text-lg font-bold text-white mb-3">نقد و بررسی و گیم‌پلی بازی</h3>
          <p className="text-gray-300 text-sm sm:text-base leading-relaxed whitespace-pre-line">
            {game.descriptionFa}
          </p>
        </div>

        {/* Features & Contents */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-white/5">
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-lime-400 flex items-center gap-2">
              <Award className="w-4 h-4" />
              <span>ویژگی‌های کلیدی این نسخه</span>
            </h4>
            <div className="space-y-2">
              {game.featuresFa.map((f, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-gray-300">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{f}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-bold text-lime-400 flex items-center gap-2">
              <PackageCheck className="w-4 h-4" />
              <span>محتویات داخل جعبه</span>
            </h4>
            <div className="space-y-2">
              {game.contentsListFa.map((c, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-gray-300">
                  <Box className="w-3.5 h-3.5 text-lime-400 shrink-0" />
                  <span>{c}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Box Dimensions & Weight */}
        <div className="p-4 rounded-2xl bg-[var(--cs-surface-raised)] border border-white/5 text-xs text-gray-400 flex flex-wrap items-center justify-between gap-4">
          <span className="font-bold text-gray-300">ابعاد و مشخصات فیزیکی جعبه:</span>
          <span>طول: {game.boxDimensions.lengthMm} mm</span>
          <span>عرض: {game.boxDimensions.widthMm} mm</span>
          <span>ارتفاع: {game.boxDimensions.heightMm} mm</span>
          <span>وزن: <strong className="text-lime-400 font-mono">{formatNumberFa(game.boxDimensions.weightGrams)} گرم</strong></span>
        </div>
      </div>

    </div>
  );
};
