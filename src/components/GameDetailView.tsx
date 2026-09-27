import React, { useMemo, useState } from 'react';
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
import { BoardGame, GameEdition, InstallmentPlanConfig } from '../types';
import { formatToman, getComplexityLabel, formatNumberFa, imageSrcSet, mechanismLabelFa, categoryLabelFa, calculateInstallmentBreakdown } from '../lib/utils';
import { buildPlanCatalog, type PublicPaymentPlan } from '../lib/payment-plans';
import { ImageLightboxModal } from './ImageLightboxModal';

interface GameDetailViewProps {
  game: BoardGame;
  /** Real installment plans from the backend; empty until they load. */
  paymentPlans?: PublicPaymentPlan[];
  onBack: () => void;
  onAddToCart: (
    game: BoardGame,
    selectedEdition?: GameEdition,
    selectedPlan?: InstallmentPlanConfig
  ) => void;
  onViewVendor: (vendorId: string) => void;
  onViewCampaign?: (campaignId: string) => void;
}

export const GameDetailView: React.FC<GameDetailViewProps> = ({
  game,
  paymentPlans,
  onBack,
  onAddToCart,
  onViewVendor,
  onViewCampaign
}) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [selectedEdition, setSelectedEdition] = useState<GameEdition>(game.editions[0]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');

  const complexity = getComplexityLabel(game.complexityWeight);
  const currentPrice = game.priceToman + (selectedEdition?.priceModifierToman || 0);

  // Installment plans come from the backend `payment_plans` table — the same ids
  // and the same equal split the API will use to price the line (see
  // lib/payment-plans.ts). Buying a game in installments used to be impossible:
  // the product's own plan payload was never surfaced here and never reached the
  // order payload.
  const planCatalog: InstallmentPlanConfig[] = useMemo(
    () => buildPlanCatalog(paymentPlans ?? []),
    [paymentPlans]
  );
  const currentPlan = planCatalog.find(p => p.id === selectedPlanId) ?? planCatalog[0];
  const isInstallment = (currentPlan?.installmentCount ?? 1) > 1;
  const planBreakdown = calculateInstallmentBreakdown(currentPrice, currentPlan);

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
    onAddToCart(game, selectedEdition, isInstallment ? currentPlan : undefined);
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-4">
        <button
          id="game-detail-back-btn"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-11 text-xs sm:text-sm font-bold text-[var(--cs-text-muted)] hover:text-purple-600 dark:hover:text-purple-400 transition-colors bg-[var(--cs-surface)] px-3.5 py-2 rounded-xl border border-[var(--cs-border-subtle)] shadow-xs"
        >
          <ChevronRight className="w-4 h-4" />
          <span>بازگشت به فروشگاه</span>
        </button>

        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 min-w-0">
          {game.vendor && (
            <button
              onClick={() => onViewVendor(game.vendorId)}
              className="flex items-center gap-2 min-h-11 text-xs font-semibold text-[var(--cs-text-secondary)] hover:text-purple-600 dark:hover:text-purple-400 bg-[var(--cs-surface)] px-3 py-1.5 rounded-xl border border-[var(--cs-border-subtle)] transition-colors shadow-xs"
            >
              <Building2 className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
              <span>ناشر: {game.vendor.nameFa}</span>
            </button>
          )}

          <button
            onClick={handleShare}
            className="flex items-center gap-1.5 min-h-11 text-xs font-semibold text-[var(--cs-text-secondary)] hover:text-purple-600 dark:hover:text-purple-400 bg-[var(--cs-surface)] px-3 py-1.5 rounded-xl border border-[var(--cs-border-subtle)] transition-colors shadow-xs"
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
            className="relative aspect-square rounded-3xl overflow-hidden bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] shadow-xl p-4 flex items-center justify-center cursor-zoom-in group"
          >
            <img
              src={activeImage}
              alt={`${game.titleFa} — تصویر اصلی`}
              width={800}
              height={800}
              fetchPriority="high"
              srcSet={imageSrcSet(activeImage, [480, 640, 800])}
              sizes="(min-width: 1024px) 42vw, 100vw"
              className="max-h-full max-w-full object-contain drop-shadow-2xl rounded-xl group-hover:scale-105 transition-all duration-300"
            />

            {/* Zoom Badge */}
            <div className="absolute top-4 left-4 bg-black/75 backdrop-blur-md text-white text-xs font-bold px-3 py-1.5 rounded-full border border-white/20 flex items-center gap-1.5 opacity-90 group-hover:opacity-100 transition-opacity">
              <ZoomIn className="w-3.5 h-3.5 text-purple-400" />
              <span>بزرگ‌نمایی تصویر</span>
            </div>

            {game.isKickstarter && (
              <div className="absolute top-4 right-4 bg-gradient-to-r from-purple-600 to-violet-600 text-white text-xs font-black px-3 py-1 rounded-full shadow-lg flex items-center gap-1">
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
                  aria-label={`نمایش تصویر ${i + 1} از ${game.titleFa}`}
                  aria-current={selectedImageIndex === i}
                  className={`w-20 h-20 rounded-2xl overflow-hidden border-2 shrink-0 bg-[var(--cs-surface)] transition-all ${
                    selectedImageIndex === i
                      ? 'border-purple-600 scale-95 shadow-md shadow-purple-600/20'
                      : 'border-[var(--cs-border-subtle)] opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={img}
                    alt={`${game.titleFa} — تصویر ${i + 1}`}
                    loading="lazy"
                    decoding="async"
                    width={160}
                    height={160}
                    srcSet={imageSrcSet(img, [160, 320])}
                    sizes="80px"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {/* Publisher Card Box */}
          <div
            onClick={() => onViewVendor(game.vendorId)}
            className="bg-[var(--cs-surface)] hover:bg-[var(--cs-surface-raised)] p-4 rounded-2xl border border-[var(--cs-border-subtle)] cursor-pointer transition-all flex items-center justify-between group shadow-xs"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[var(--cs-surface-high)] border border-[var(--cs-border-subtle)] overflow-hidden flex items-center justify-center">
                {game.vendor?.logo ? (
                  <img
                    src={game.vendor.logo}
                    alt={game.vendor.nameFa}
                    loading="lazy"
                    decoding="async"
                    width={96}
                    height={96}
                    srcSet={imageSrcSet(game.vendor.logo, [96, 192])}
                    sizes="48px"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Building2 className="w-6 h-6 text-purple-600 dark:text-purple-400" />
                )}
              </div>
              <div>
                <span className="text-[11px] text-[var(--cs-text-muted)] block font-medium">ناشر و تولیدکننده:</span>
                <strong className="text-sm font-bold text-[var(--cs-text)] group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors">
                  {game.vendor?.nameFa || 'استودیو بازی‌سازی'}
                </strong>
              </div>
            </div>
            <span className="text-xs text-purple-600 dark:text-purple-400 font-bold flex items-center gap-1 group-hover:-translate-x-1 transition-transform">
              پروفایل ناشر
              <ChevronRight className="w-3.5 h-3.5 rotate-180" />
            </span>
          </div>

        </div>

        {/* Left 7 Columns (Details, Specs, Editions, Direct Buy CTA) */}
        <div className="lg:col-span-7 space-y-6">

          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20 text-xs font-bold px-2.5 py-1 rounded-lg">
                سال چاپ: {game.yearPublished}
              </span>
              {game.bggRank && (
                <span className="bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] text-xs font-bold px-2.5 py-1 rounded-lg border border-[var(--cs-border-subtle)]">
                  رتبه در BGG: #{game.bggRank}
                </span>
              )}
            </div>

            <h1 className="min-w-0 text-2xl sm:text-3xl font-black text-[var(--cs-text)] leading-tight">
              {game.titleFa}
            </h1>
            <p className="text-sm text-[var(--cs-text-muted)] font-mono mt-1">
              {game.titleEn}
            </p>
          </div>

          {/* BGG Technical Spec Sheet Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[var(--cs-surface)] p-4 rounded-2xl border border-[var(--cs-border-subtle)] shadow-xs">
            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-[var(--cs-border-subtle)] text-center">
              <Users className="w-4 h-4 text-purple-600 dark:text-purple-400 mx-auto mb-1" />
              <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">تعداد بازیکن</span>
              <strong className="text-xs text-[var(--cs-text)] font-bold">{game.minPlayers} الی {game.maxPlayers} نفر</strong>
              <span className="text-[9px] text-purple-700 dark:text-purple-300 block mt-0.5 font-semibold">بهترین: {game.bestPlayerCount}</span>
            </div>

            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-[var(--cs-border-subtle)] text-center">
              <Clock className="w-4 h-4 text-purple-600 dark:text-purple-400 mx-auto mb-1" />
              <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">مدت زمان بازی</span>
              <strong className="text-xs text-[var(--cs-text)] font-bold">{game.minPlaytime}-{game.maxPlaytime} دقیقه</strong>
              <span className="text-[9px] text-[var(--cs-text-muted)] block mt-0.5">رده سنی: +{game.minAge} سال</span>
            </div>

            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-[var(--cs-border-subtle)] text-center">
              <Layers className="w-4 h-4 text-purple-600 dark:text-purple-400 mx-auto mb-1" />
              <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">درجه سختی</span>
              <strong className="text-xs text-purple-700 dark:text-purple-300 font-bold">{game.complexityWeight.toFixed(2)} از ۵</strong>
              <span className="text-[9px] text-[var(--cs-text-muted)] block mt-0.5 truncate">{complexity.label}</span>
            </div>

            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-[var(--cs-border-subtle)] text-center">
              <Star className="w-4 h-4 text-amber-500 fill-amber-500 mx-auto mb-1" />
              <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">امتیاز کاربران</span>
              <strong className="text-xs text-[var(--cs-text)] font-bold">{game.rating.toFixed(1)} / ۱۰</strong>
              <span className="text-[9px] text-[var(--cs-text-muted)] block mt-0.5">({formatNumberFa(game.reviewsCount)} نظر)</span>
            </div>
          </div>

          {/* Editions Selector (نسخه‌های مختلف) */}
          {game.editions.length > 0 && (
            <div className="space-y-3">
              <span className="text-xs font-bold text-[var(--cs-text-secondary)] block">انتخاب ویرایش / نسخه بازی:</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {game.editions.map((ed) => (
                  <button
                    key={ed.id}
                    onClick={() => setSelectedEdition(ed)}
                    className={`p-3.5 rounded-2xl border text-right transition-all flex flex-col justify-between ${
                      selectedEdition.id === ed.id
                        ? 'bg-purple-500/10 border-purple-500 text-purple-700 dark:text-purple-300 shadow-md ring-1 ring-purple-500/30'
                        : 'bg-[var(--cs-surface)] border-[var(--cs-border-subtle)] text-[var(--cs-text-secondary)] hover:border-purple-500/30'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <strong className="text-xs sm:text-sm font-bold text-[var(--cs-text)]">{ed.name}</strong>
                        {selectedEdition.id === ed.id && <Check className="w-4 h-4 text-purple-600 dark:text-purple-400" />}
                      </div>
                      <p className="text-[11px] text-[var(--cs-text-muted)]">ناشر: {ed.publisher} ({ed.language})</p>
                    </div>

                    {ed.priceModifierToman > 0 && (
                      <span className="text-xs font-bold text-purple-700 dark:text-purple-400 mt-2 font-mono">
                        + {formatToman(ed.priceModifierToman)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Pricing & Add to Cart Action */}
          <div className="bg-gradient-to-br from-purple-500/[0.06] to-[var(--cs-surface)] p-5 rounded-3xl border border-purple-500/15 space-y-4 shadow-sm">
            {/* Payment terms — the plan travels with the cart line and is priced by
                the backend (equal split + its own interest/fees). */}
            {planCatalog.length > 1 && (
              <div className="space-y-2">
                <span className="text-xs font-bold text-[var(--cs-text-secondary)] block">نحوه پرداخت:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {planCatalog.map(plan => {
                    const selected = currentPlan?.id === plan.id;
                    const option = calculateInstallmentBreakdown(currentPrice, plan);
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`p-2.5 rounded-2xl border text-right transition-all ${
                          selected
                            ? 'bg-purple-500/10 border-purple-500 ring-1 ring-purple-500/30'
                            : 'bg-[var(--cs-surface-raised)] border-[var(--cs-border-subtle)] hover:border-purple-500/30'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                            selected ? 'border-purple-500 bg-purple-500' : 'border-gray-400'
                          }`}>
                            {selected && <span className="w-1.5 h-1.5 rounded-full bg-black" />}
                          </span>
                          <strong className="text-xs text-[var(--cs-text)]">{plan.title}</strong>
                        </div>
                        <span className="text-[10px] text-[var(--cs-text-muted)] block mt-1">
                          {plan.installmentCount > 1
                            ? `پیش‌پرداخت امروز: ${formatToman(option.advancePayableTodayToman)}`
                            : `تسویه کامل: ${formatToman(currentPrice)}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-xs text-[var(--cs-text-muted)] block font-medium">
                  {isInstallment ? 'مبلغ قابل پرداخت امروز:' : 'مبلغ نهایی سفارش:'}
                </span>
                <div className="text-2xl sm:text-3xl font-black text-purple-700 dark:text-purple-400 font-mono mt-0.5">
                  {formatToman(isInstallment ? planBreakdown.advancePayableTodayToman : currentPrice)}
                </div>
                {isInstallment && (
                  <span className="text-[11px] text-[var(--cs-text-muted)] block mt-1 font-mono">
                    مجموع تعهد: {formatToman(planBreakdown.totalPayableToman)} • {formatNumberFa(currentPlan.installmentCount)} قسط
                  </span>
                )}
              </div>

              <div className="text-left text-xs">
                <span className="text-[var(--cs-text-muted)]">وضعیت: </span>
                <strong className="text-emerald-600 dark:text-emerald-400 font-bold">
                  {game.inStock ? `موجود در انبار (${formatNumberFa(game.stockCount)} عدد)` : 'پیش‌خرید کیک‌استارتر'}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                id="add-game-to-cart-btn"
                onClick={handleBuy}
                className="w-full bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white font-black py-3.5 px-6 rounded-2xl shadow-xl shadow-purple-900/25 text-sm transition-transform active:scale-98 flex items-center justify-center gap-2"
              >
                <ShoppingCart className="w-4 h-4 text-white" />
                <span className="text-white">افزودن به سبد خرید</span>
              </button>

              {game.isKickstarter && game.campaignId && onViewCampaign && (
                <button
                  onClick={() => onViewCampaign(game.campaignId!)}
                  className="w-full bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-purple-700 dark:text-purple-300 font-bold py-3.5 px-4 rounded-2xl border border-purple-500/25 text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <Flame className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  <span>مشاهده کمپین کیک‌استارتر</span>
                </button>
              )}
            </div>
          </div>

          {/* Mechanisms & Categories Tags */}
          <div className="space-y-3 pt-2">
            <span className="text-xs font-bold text-[var(--cs-text-secondary)] block">مکانیزم‌ها و دسته‌بندی‌های BGG:</span>
            <div className="flex flex-wrap gap-1.5">
              {game.mechanisms.map((mech, i) => (
                <span key={i} className="bg-[var(--cs-surface)] text-[var(--cs-text-secondary)] text-xs px-2.5 py-1 rounded-lg border border-[var(--cs-border-subtle)] font-medium">
                  ⚙️ {mechanismLabelFa(mech)}
                </span>
              ))}
              {game.categories.map((cat, i) => (
                <span key={i} className="bg-purple-500/10 text-purple-700 dark:text-purple-300 text-xs px-2.5 py-1 rounded-lg border border-purple-500/20 font-medium">
                  🏷️ {categoryLabelFa(cat)}
                </span>
              ))}
            </div>
          </div>

        </div>

      </div>

      {/* Description & Contents */}
      <div className="bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl p-6 sm:p-8 space-y-6 shadow-xs">
        <div>
          <h3 className="text-lg font-bold text-[var(--cs-text)] mb-3">نقد و بررسی و گیم‌پلی بازی</h3>
          <p className="text-[var(--cs-text-secondary)] text-sm sm:text-base leading-relaxed whitespace-pre-line font-normal">
            {game.descriptionFa}
          </p>
        </div>

        {/* Features & Contents */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-[var(--cs-border-subtle)]">
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-purple-700 dark:text-purple-400 flex items-center gap-2">
              <Award className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>ویژگی‌های کلیدی این نسخه</span>
            </h4>
            <div className="space-y-2">
              {game.featuresFa.map((f, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-[var(--cs-text-secondary)] font-medium">
                  <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
                  <span>{f}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-bold text-purple-700 dark:text-purple-400 flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>محتویات داخل جعبه</span>
            </h4>
            <div className="space-y-2">
              {game.contentsListFa.map((c, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-[var(--cs-text-secondary)] font-medium">
                  <Box className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                  <span>{c}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Box Dimensions & Weight */}
        <div className="p-4 rounded-2xl bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] text-xs text-[var(--cs-text-muted)] flex flex-wrap items-center justify-between gap-4">
          <span className="font-bold text-[var(--cs-text-secondary)]">ابعاد و مشخصات فیزیکی جعبه:</span>
          <span>طول: {game.boxDimensions.lengthMm} mm</span>
          <span>عرض: {game.boxDimensions.widthMm} mm</span>
          <span>ارتفاع: {game.boxDimensions.heightMm} mm</span>
          <span>وزن: <strong className="text-purple-700 dark:text-purple-400 font-mono font-bold">{formatNumberFa(game.boxDimensions.weightGrams)} گرم</strong></span>
        </div>
      </div>

    </div>
  );
};
