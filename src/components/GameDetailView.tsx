import { CatalogImage } from './CatalogImage';
import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
import React, { useEffect, useMemo, useState } from 'react';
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
  ArrowRight,
  MessageSquare
} from 'lucide-react';
import { BoardGame, GameEdition, InstallmentPlanConfig, SelectedAddon, StorePaymentMethod } from '../types';
import { formatToman, getComplexityLabel, formatNumberFa, imageSrcSet, mechanismLabelFa, categoryLabelFa, calculateInstallmentBreakdown, formatGameRange } from '../lib/utils';
import { buildPlanCatalog, cashPlan, type PublicPaymentPlan } from '../lib/payment-plans';
import { productGatewayOptions } from '../lib/product-gateways';
import { ImageLightboxModal } from './ImageLightboxModal';
import { RichText } from './RichText';
import { ProductReviews } from './ProductReviews';
import { SavingsCard } from './SavingsCard';
import { PurchaseBenefits } from './PurchaseBenefits';
import { PaymentGatewayCard } from './PaymentGatewayCard';

type DetailTab = 'story' | 'features' | 'contents' | 'specs' | 'reviews';

/** Tab order — also the order the arrow keys walk (RTL: left = next). */
const DETAIL_TAB_ORDER: DetailTab[] = ['story', 'features', 'contents', 'specs', 'reviews'];

interface GameDetailViewProps {
  game: BoardGame;
  initialReviews?: import('../lib/reviews').InitialReviews;
  /** Real installment plans from the backend; empty until they load. */
  paymentPlans?: PublicPaymentPlan[];
  appearance?: 'default' | 'preview';
  onBack: () => void;
  onAddToCart: (
    game: BoardGame,
    selectedEdition?: GameEdition,
    selectedPlan?: InstallmentPlanConfig,
    quantity?: number,
    addons?: SelectedAddon[],
    paymentMethod?: StorePaymentMethod,
  ) => void;
  onViewVendor: (vendorId: string) => void;
  onViewCampaign?: (campaignId: string) => void;
}

export const GameDetailView: React.FC<GameDetailViewProps> = ({
  game,
  initialReviews,
  paymentPlans,
  appearance = 'default',
  onBack,
  onAddToCart,
  onViewVendor,
  onViewCampaign
}) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [selectedEdition, setSelectedEdition] = useState<GameEdition>(game.editions.find(edition => edition.inStock) || game.editions[0]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<DetailTab>('story');
  useEffect(() => {
    const selectLinkedTab = () => {
      const linked: Record<string, DetailTab> = {
        '#about-game': 'story', '#game-features': 'features',
        '#box-contents': 'contents', '#game-specs': 'specs', '#game-reviews': 'reviews',
      };
      const tab = linked[window.location.hash];
      if (tab) {
        setActiveTab(tab);
        requestAnimationFrame(() => document.getElementById('detail-panel-' + tab)?.scrollIntoView({ block: 'start' }));
      }
    };
    selectLinkedTab();
    window.addEventListener('hashchange', selectLinkedTab);
    return () => window.removeEventListener('hashchange', selectLinkedTab);
  }, []);
  // Seeded from the product's aggregate, then kept live by the reviews tab so
  // writing a review updates its own tab label instead of leaving a stale count.
  const [reviewsCount, setReviewsCount] = useState(game.reviewsCount);
  useEffect(() => setReviewsCount(game.reviewsCount), [game.id, game.reviewsCount]);

  const complexity = getComplexityLabel(game.complexityWeight);
  const currentPrice = game.priceToman + (selectedEdition?.priceModifierToman || 0);

  // Installment plans come from the backend `payment_plans` table — the same ids
  // and the same equal split the API will use to price the line (see
  // lib/payment-plans.ts). Buying a game in installments used to be impossible:
  // the product's own plan payload was never surfaced here and never reached the
  // order payload.
  //
  // The catalog is gated ONLY on the product's own «قابل خرید اقساطی» flag.
  // It is deliberately NOT gated on stock: a sold-out game must still show its
  // payment terms so the customer can plan ahead, while the add-to-cart button
  // stays disabled. A «به‌زودی» game is not on sale at all, so its terms are
  // hidden until it is released.
  const planCatalog: InstallmentPlanConfig[] = useMemo(() => {
    if (!game.installmentSupported || game.isComingSoon) return [];
    const plans = paymentPlans ?? [];
    const allowed = game.paymentPlanIds;
    const applicable =
      Array.isArray(allowed) && allowed.length > 0
        ? plans.filter((p) => allowed.includes(p.id))
        : Array.isArray(allowed) && allowed.length === 0
          ? []
          : plans;
    return buildPlanCatalog(applicable);
  }, [paymentPlans, game.installmentSupported, game.isComingSoon, game.paymentPlanIds]);
  const currentPlan = planCatalog.find(p => p.id === selectedPlanId) ?? planCatalog[0];
  const gatewayOptions = productGatewayOptions(game, currentPrice);
  const gateway = gatewayOptions.find(option => option.id === selectedPlanId);
  const isInstallment = (currentPlan?.installmentCount ?? 1) > 1;
  const planBreakdown = calculateInstallmentBreakdown(currentPrice, currentPlan);

  // ── What this purchase is WORTH to the customer, next to what it costs ──
  // Both numbers come from the same data the order uses: `originalPriceToman`
  // is the pre-discount price the panels set — the selected edition's own
  // modifier moves both sides of the comparison together — and
  // `cashbackPercent` is the EFFECTIVE rate the backend pinned for this
  // product (its own override, else the global policy; 0 while cashback is
  // off), so the card can never promise money the wallet will not receive.
  const originalPriceToman = game.originalPriceToman
    ? game.originalPriceToman + (selectedEdition?.priceModifierToman || 0)
    : 0;
  const discountAmount =
    originalPriceToman > currentPrice ? originalPriceToman - currentPrice : 0;
  const discountPercent =
    discountAmount > 0
      ? Math.round((discountAmount / originalPriceToman) * 100)
      : 0;
  const cashbackPercent = currentPlan?.cashbackEnabled === false ? 0 : (game.cashbackPercent ?? 0);
  const cashbackAmount =
    cashbackPercent > 0 ? Math.round((currentPrice * cashbackPercent) / 100) : 0;
  const hasPromo = discountAmount > 0 || cashbackAmount > 0;

  const galleryImages = [
    game.images.cover,
    game.images.box3D,
    ...(game.images.gallery || [])
  ].filter(Boolean) as string[];

  const activeImage = galleryImages[selectedImageIndex] || game.images.cover;

  // Tab labels carry their own counts, so the reader can see at a glance that
  // there ARE 12 features without opening the tab.
  const detailTabs: Array<{
    key: DetailTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'story', label: 'نقد و بررسی', icon: Sparkles },
    { key: 'features', label: `ویژگی‌ها (${formatNumberFa(game.featuresFa.length)})`, icon: Award },
    {
      key: 'contents',
      label: `محتویات جعبه (${formatNumberFa(game.contentsListFa.length)})`,
      icon: PackageCheck
    },
    { key: 'specs', label: 'مشخصات فنی', icon: Box },
    // The count comes from the product's own aggregate, which the backend keeps
    // in sync with its APPROVED reviews — so it can never over-promise.
    { key: 'reviews', label: `نظرات (${formatNumberFa(reviewsCount)})`, icon: MessageSquare }
  ];

  const specRows = useMemo(() => {
    const rows: Array<{ label: string; value: string }> = [];
    const has = (v: number | undefined) => typeof v === 'number' && v > 0;

    if (has(game.minPlayers) || has(game.maxPlayers)) {
      rows.push({
        label: 'تعداد بازیکنان',
        value: formatGameRange(game.minPlayers, game.maxPlayers, 'نفر')
      });
    }
    if (game.bestPlayerCount && game.bestPlayerCount !== '-') {
      rows.push({ label: 'بهترین حالت', value: `${game.bestPlayerCount} نفر` });
    }
    if (game.recommendedPlayerCount && game.recommendedPlayerCount !== '-') {
      rows.push({ label: 'تعداد پیشنهادی', value: `${game.recommendedPlayerCount} نفر` });
    }
    if (has(game.minPlaytime) || has(game.maxPlaytime)) {
      rows.push({
        label: 'زمان بازی',
        value: formatGameRange(game.minPlaytime, game.maxPlaytime, 'دقیقه')
      });
    }
    if (has(game.minAge)) {
      rows.push({ label: 'حداقل سن', value: `${formatNumberFa(game.minAge)} سال` });
    }
    if (has(game.complexityWeight)) {
      // `complexity` is a {label,color,desc} object, not a string —
      // interpolating it directly rendered "[object Object]".
      rows.push({
        label: 'میزان پیچیدگی',
        value: `${formatNumberFa(game.complexityWeight)} از ۵ — ${complexity.label}`
      });
    }
    if (has(game.yearPublished)) {
      rows.push({ label: 'سال انتشار', value: formatNumberFa(game.yearPublished) });
    }
    if (game.bggRank) {
      rows.push({ label: 'رتبه جهانی BGG', value: `#${formatNumberFa(game.bggRank)}` });
    }
    if (game.reviewsCount) {
      rows.push({
        label: 'امتیاز کاربران',
        value: `${game.rating} از ۵ (${formatNumberFa(game.reviewsCount)} نظر)`
      });
    }
    if (game.editions.length > 1) {
      rows.push({
        label: 'تعداد نسخه‌ها',
        value: `${formatNumberFa(game.editions.length)} نسخه`
      });
    }
    if (game.images.gallery?.length) {
      rows.push({
        label: 'تصاویر گالری',
        value: `${formatNumberFa(game.images.gallery.length)} تصویر`
      });
    }

    return rows;
  }, [game, complexity]);

  const handleShare = () => {
    navigator.clipboard?.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  // A product with a LIVE campaign is a PRE-ORDER: the campaign page owns the
  // sale. Letting it be added to the cart here would sell the same board game
  // twice — once ready to ship, once as a pre-order — at two prices, and the
  // pre-order's stock/quota would never see the sale.
  const preorderCampaign = game.preorderCampaign;
  const isPreorder = Boolean(preorderCampaign);
  // A «به‌زودی» product is announced, not released: its page stays reachable
  // so the game can be discovered, but ordering must stay disabled.
  const isComingSoon = Boolean(game.isComingSoon);
  const isOutOfStock = !game.inStock || selectedEdition?.inStock === false;
  const showPrice = !isOutOfStock && !isComingSoon;
  const canBuy = !isOutOfStock && !isPreorder && !isComingSoon;
  const grayscaleCover = !game.inStock ? game.images.cover : undefined;

  const handleBuy = () => {
    if (!canBuy) return;
    onAddToCart(game, selectedEdition, isInstallment ? currentPlan : undefined, undefined, undefined, gateway?.id ?? 'card_to_card');
  };

  // Untracked products (no inventory row yet) report no count at all — they are
  // simply "available", which is not the same as a tracked "0".
  const stockLabel = isComingSoon
    ? 'به‌زودی'
    : isOutOfStock
      ? 'ناموجود'
      : game.stockCount == null
        ? 'موجود'
        : `موجود در انبار (${formatNumberFa(game.stockCount)} عدد)`;

  return (
    <div data-store-page="GameDetailView" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-in fade-in">

      {/* Lightbox Modal for Image Zoom */}
      <ImageLightboxModal
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        images={galleryImages}
        initialIndex={selectedImageIndex}
        title={game.titleFa}
        grayscaleImage={grayscaleCover}
      />

      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-4">
        <StoreLink href={"/shop"}
          id="game-detail-back-btn"
          onSelect={onBack}
          className="inline-flex items-center gap-1.5 min-h-11 text-xs sm:text-sm font-bold text-[var(--cs-text-muted)] hover:text-purple-600 dark:hover:text-purple-400 transition-colors bg-[var(--cs-surface)] px-3.5 py-2 rounded-xl border border-[var(--cs-border-subtle)] shadow-xs"
        >
          <ChevronRight className="w-4 h-4" />
          <span>بازگشت به فروشگاه</span>
        </StoreLink>

        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 min-w-0">
          {game.vendor && appearance !== 'preview' && (
            <StoreLink href={catalogPath('vendors', game.vendor || { id: game.vendorId })}
              onSelect={() => onViewVendor(game.vendorId)}
              className="flex items-center gap-2 min-h-11 text-xs font-semibold text-[var(--cs-text-secondary)] hover:text-purple-600 dark:hover:text-purple-400 bg-[var(--cs-surface)] px-3 py-1.5 rounded-xl border border-[var(--cs-border-subtle)] transition-colors shadow-xs"
            >
              <Building2 className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
              <span>ناشر: {game.vendor.nameFa}</span>
            </StoreLink>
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

      <nav aria-label="دسترسی سریع به بخش‌های محصول" className="flex gap-2 overflow-x-auto rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-2 shadow-sm">
        <a href="#purchase-options" className="shrink-0 rounded-xl bg-purple-600 px-4 py-3 text-sm font-bold text-white hover:bg-purple-700">قیمت و خرید</a>
        {([['#about-game', 'معرفی'], ['#game-specs', 'مشخصات'], ['#box-contents', 'داخل جعبه'], ['#game-reviews', 'دیدگاه‌ها']] as const).map(([href, label]) =>
          <a key={href} href={href} onClick={() => setActiveTab(({ '#about-game': 'story', '#game-specs': 'specs', '#box-contents': 'contents', '#game-reviews': 'reviews' } as Record<string, DetailTab>)[href])} className="shrink-0 rounded-xl px-4 py-3 text-sm font-semibold text-[var(--cs-text-secondary)] hover:bg-[var(--cs-surface-raised)] hover:text-[var(--cs-text)]">{label}</a>
        )}
      </nav>

      {/* Main Product Layout */}
      <div data-store-ui="product-layout" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

        {/* Right 5 Columns (Image Gallery & Zoom) */}
        <div className="lg:col-span-5 space-y-4">
          <div
            onClick={() => setIsLightboxOpen(true)}
            role="button" tabIndex={0} aria-label="بزرگ‌نمایی تصویر محصول"
            onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setIsLightboxOpen(true);}}}
            data-store-ui="gallery"
            className="relative aspect-square rounded-3xl overflow-hidden bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] shadow-xl p-4 flex items-center justify-center cursor-zoom-in group"
          >
            <CatalogImage
              src={activeImage}
              alt={`${game.titleFa} — تصویر اصلی`}
              width={800}
              height={800}
              fetchPriority="high"
              srcSet={imageSrcSet(activeImage, [480, 640, 800])}
              sizes="(min-width: 1024px) 42vw, 100vw"
              className={`max-h-full max-w-full object-contain drop-shadow-2xl rounded-xl group-hover:scale-105 transition-all duration-300 ${!game.inStock && activeImage === game.images.cover ? 'grayscale' : ''}`}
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

            {isComingSoon && (
              <div className="absolute top-16 left-4 bg-amber-500 text-white text-xs font-black px-3 py-1 rounded-full shadow-lg flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span>به‌زودی</span>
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
                  <CatalogImage
                    src={img}
                    alt={`${game.titleFa} — تصویر ${i + 1}`}
                    loading="lazy"
                    decoding="async"
                    width={160}
                    height={160}
                    srcSet={imageSrcSet(img, [160, 320])}
                    sizes="80px"
                    className={`w-full h-full object-cover ${grayscaleCover === img ? 'grayscale' : ''}`}
                  />
                </button>
              ))}
            </div>
          )}

          {/* Publisher Card Box */}
          <StoreLink href={catalogPath('vendors', game.vendor || { id: game.vendorId })}
            onSelect={() => onViewVendor(game.vendorId)}
            className="block bg-[var(--cs-surface)] hover:bg-[var(--cs-surface-raised)] p-4 rounded-2xl border border-[var(--cs-border-subtle)] cursor-pointer transition-all flex items-center justify-between group shadow-xs"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[var(--cs-surface-high)] border border-[var(--cs-border-subtle)] overflow-hidden flex items-center justify-center">
                {game.vendor?.logo ? (
                  <CatalogImage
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
          </StoreLink>

        </div>

        {/* Left 7 Columns (Details, Specs, Editions, Direct Buy CTA) */}
        <div className="lg:col-span-7 space-y-6">

          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              {game.yearPublished > 0 && <span className="bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20 text-xs font-bold px-2.5 py-1 rounded-lg">
                سال چاپ: {formatNumberFa(game.yearPublished)}
              </span>}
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
          <div data-store-ui="specs" className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[var(--cs-surface)] p-4 rounded-2xl border border-[var(--cs-border-subtle)] shadow-xs">
            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-[var(--cs-border-subtle)] text-center">
              <Users className="w-4 h-4 text-purple-600 dark:text-purple-400 mx-auto mb-1" />
              <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">تعداد بازیکن</span>
              <strong className="text-xs text-[var(--cs-text)] font-bold">{formatGameRange(game.minPlayers, game.maxPlayers, 'نفر')}</strong>
              <span className="text-[9px] text-purple-700 dark:text-purple-300 block mt-0.5 font-semibold">بهترین: {game.bestPlayerCount}</span>
            </div>

            <div className="p-2.5 bg-[var(--cs-surface-raised)] rounded-xl border border-[var(--cs-border-subtle)] text-center">
              <Clock className="w-4 h-4 text-purple-600 dark:text-purple-400 mx-auto mb-1" />
              <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">مدت زمان بازی</span>
              <strong className="text-xs text-[var(--cs-text)] font-bold">{formatGameRange(game.minPlaytime, game.maxPlaytime, 'دقیقه')}</strong>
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
              <strong className="text-xs text-[var(--cs-text)] font-bold">{game.rating.toFixed(1)} / ۵</strong>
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
                    aria-pressed={selectedEdition.id === ed.id}
                    disabled={!ed.inStock}
                    data-store-ui="choice"
                    className={`p-3.5 rounded-2xl border text-right transition-all flex flex-col justify-between ${
                      selectedEdition.id === ed.id
                        ? 'bg-[var(--cs-surface-high)] border-purple-500 text-purple-700 dark:text-purple-300 shadow-md ring-1 ring-purple-500/30'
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

                    {game.inStock && !isComingSoon && ed.inStock && ed.priceModifierToman > 0 && (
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
          <div data-store-ui="purchase-panel" id="purchase-options" className="scroll-mt-28 bg-gradient-to-br from-purple-500/[0.08] to-[var(--cs-surface)] p-5 rounded-3xl border border-purple-500/30 space-y-4 shadow-sm">
            {/* Payment terms — the plan travels with the cart line and is priced by
                the backend (equal split + its own interest/fees). */}
            {showPrice && (planCatalog.length > 1 || gatewayOptions.length > 0) && (
              <div className="space-y-2">
                <span className="text-xs font-bold text-[var(--cs-text-secondary)] block">نحوه پرداخت:</span>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-2">
                  {(planCatalog.length ? planCatalog : [cashPlan()]).map(plan => {
                    const selected = !gateway && (currentPlan?.id ?? plan.id) === plan.id;
                    if (plan.installmentCount === 1) {
                      return (
                        <PaymentGatewayCard
                          key={plan.id}
                          gateway="card_to_card"
                          selected={selected}
                          totalToman={currentPrice}
                          onSelect={() => setSelectedPlanId(plan.id)}
                        />
                      );
                    }
                    const option = calculateInstallmentBreakdown(currentPrice, plan);
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlanId(plan.id)}
                        aria-pressed={selected}
                        data-store-ui="choice"
                        className={`p-2.5 rounded-2xl border text-right transition-all ${
                          selected
                            ? 'bg-[var(--cs-surface-high)] border-purple-500 ring-1 ring-purple-500/30'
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
                            {plan.cashbackEnabled === false && <span className="text-[11px] text-[var(--cs-text-muted)]">بدون کش‌بک</span>}
                        </div>
                        <span className="text-[10px] text-[var(--cs-text-muted)] block mt-1">
                          پیش‌پرداخت امروز: {formatToman(option.advancePayableTodayToman)}
                        </span>
                      </button>
                    );
                  })}
                  {gatewayOptions.map(option => (
                    <PaymentGatewayCard
                      key={option.id}
                      gateway={option.id}
                      selected={gateway?.id === option.id}
                      totalToman={option.totalToman}
                      fee={{ percent: option.percent, amountToman: option.feeToman }}
                      onSelect={() => setSelectedPlanId(option.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Advertising block — loud on purpose: the customer sees the
                discount and the cashback in toman before the price line. */}
            {showPrice && appearance !== 'preview' && hasPromo && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {discountAmount > 0 && (
                  <div className="flex items-center gap-3 rounded-2xl border border-rose-500/30 bg-gradient-to-l from-rose-500/15 via-rose-500/10 to-amber-500/10 px-4 py-3 shadow-sm">
                    <span className="shrink-0 rounded-xl bg-gradient-to-br from-rose-600 to-red-600 px-2.5 py-1.5 text-sm font-black text-white shadow-md shadow-rose-600/30">
                      ٪{formatNumberFa(discountPercent)}
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-xs font-black text-rose-700 dark:text-rose-300">
                        تخفیف ویژه
                      </strong>
                      <span className="block text-[11px] font-bold text-[var(--cs-text-secondary)] mt-0.5">
                        {formatToman(discountAmount)} سود شما نسبت به قیمت قبلی
                      </span>
                    </span>
                  </div>
                )}

                {cashbackAmount > 0 && (
                  <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-gradient-to-l from-emerald-500/15 via-emerald-500/10 to-teal-500/10 px-4 py-3 shadow-sm">
                    <span className="shrink-0 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 px-2.5 py-1.5 text-sm font-black text-white shadow-md shadow-emerald-600/30">
                      ٪{formatNumberFa(cashbackPercent)}
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-xs font-black text-emerald-700 dark:text-emerald-300">
                        کش‌بک نقدی
                      </strong>
                      <span className="block text-[11px] font-bold text-[var(--cs-text-secondary)] mt-0.5">
                        {formatToman(cashbackAmount)} به کیف پول شما برمی‌گردد
                      </span>
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-baseline justify-between">
              {showPrice && <div>
                {/* The price BEFORE the discount sits ABOVE the payable price:
                    you read what it used to cost, then what you pay today. It
                    is one step below the headline price on purpose — proof the
                    discount is real without competing with the number charged. */}
                {discountAmount > 0 && (
                  <span className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="text-[var(--cs-text-muted)] text-xs font-bold">قیمت بدون تخفیف:</span>
                    <span className="text-xl sm:text-2xl font-black text-[var(--cs-text-secondary)] line-through decoration-rose-500/70 decoration-2 font-mono">
                      {formatToman(originalPriceToman)}
                    </span>
                    <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                      {formatNumberFa(discountPercent)}٪ تخفیف
                    </span>
                  </span>
                )}

                <span className="text-xs text-[var(--cs-text-muted)] block font-medium">
                  {gateway ? `جمع کالا با کارمزد ${gateway.name}` : isInstallment ? 'مبلغ قابل پرداخت امروز:' : appearance === 'preview' ? 'قیمت کالا:' : 'مبلغ نهایی سفارش:'}
                </span>
                <div className="text-2xl sm:text-3xl font-black text-purple-700 dark:text-purple-400 font-mono mt-0.5">
                  {formatToman(gateway?.totalToman ?? (isInstallment ? planBreakdown.advancePayableTodayToman : currentPrice))}
                </div>

                {isInstallment && (
                  <span className="text-[11px] text-[var(--cs-text-muted)] block mt-1 font-mono">
                    مجموع تعهد: {formatToman(planBreakdown.totalPayableToman)} • {formatNumberFa(currentPlan.installmentCount)} قسط
                  </span>
                )}
              </div>}

              <div className="text-left text-xs">
                <span className="text-[var(--cs-text-muted)]">وضعیت: </span>
                <strong
                  className={
                    isComingSoon
                      ? 'text-amber-600 dark:text-amber-400 font-bold'
                      : isOutOfStock
                        ? 'text-rose-600 dark:text-rose-400 font-bold'
                        : 'text-emerald-600 dark:text-emerald-400 font-bold'
                  }
                >
                  {stockLabel}
                </strong>
              </div>
            </div>

            {/* One gold card under the price and payment terms: the discount
                and the cashback added up, then the breakdown in parentheses. */}
            {showPrice && (appearance === 'preview' ? <PurchaseBenefits discountToman={discountAmount} cashbackToman={cashbackAmount} cashbackPercent={cashbackPercent} /> : <SavingsCard
              priceToman={currentPrice}
              originalPriceToman={discountAmount > 0 ? originalPriceToman : undefined}
              cashbackToman={cashbackAmount}
              cashbackRatePercent={cashbackPercent}
              installmentCostToman={planBreakdown.interestAmountToman}
              priceLabel={isInstallment ? 'قیمت کالا' : 'قیمت'}
            />)}

            {isPreorder && (
              <div className="rounded-2xl border border-purple-500/30 bg-purple-500/10 p-3 text-xs text-purple-800 dark:text-purple-200 flex items-start gap-2">
                <Flame className="w-4 h-4 shrink-0 mt-0.5 text-purple-600 dark:text-purple-400" />
                <span>
                  این محصول در حال <strong>پیش‌خرید</strong> است؛ سفارش آن فقط از صفحهٔ کمپین ثبت
                  می‌شود تا قیمت، موجودی و شرایط همان پیش‌خرید اعمال شود.
                </span>
              </div>
            )}

            {isComingSoon && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  این بازی <strong>به‌زودی</strong> عرضه می‌شود و هنوز قابل سفارش نیست؛
                  به‌محض آماده‌شدن فروش، همین صفحه فعال خواهد شد.
                </span>
              </div>
            )}

            <div data-store-ui="buy-actions" className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button data-store-ui="primary"
                id="add-game-to-cart-btn"
                onClick={handleBuy}
                disabled={!canBuy}
                className={
                  canBuy
                    ? "w-full bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white font-black py-3.5 px-6 rounded-2xl shadow-xl shadow-purple-900/25 text-sm transition-transform active:scale-98 flex items-center justify-center gap-2 cursor-pointer"
                    : "w-full bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)] font-black py-3.5 px-6 rounded-2xl border border-[var(--cs-border-subtle)] text-sm flex items-center justify-center gap-2 cursor-not-allowed"
                }
              >
                <ShoppingCart className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isPreorder
                    ? 'در حال پیش‌خرید — از صفحهٔ کمپین سفارش دهید'
                    : isComingSoon
                      ? 'به‌زودی — فعلاً قابل سفارش نیست'
                      : isOutOfStock
                        ? 'ناموجود'
                        : 'افزودن به سبد خرید'}
                </span>
              </button>

              {game.isKickstarter && game.campaignId && onViewCampaign && (
                <button
                  onClick={() => onViewCampaign(game.campaignId!)}
                  className={
                    isPreorder
                      ? "w-full bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white font-black py-3.5 px-4 rounded-2xl shadow-xl shadow-purple-900/25 text-sm transition-colors flex items-center justify-center gap-1.5"
                      : "w-full bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-purple-700 dark:text-purple-300 font-bold py-3.5 px-4 rounded-2xl border border-purple-500/25 text-xs transition-colors flex items-center justify-center gap-1.5"
                  }
                >
                  <Flame className="w-4 h-4" />
                  <span>{isPreorder ? 'ثبت پیش‌خرید در صفحهٔ کمپین' : 'مشاهده کمپین کیک‌استارتر'}</span>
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
                  {mechanismLabelFa(mech)}
                </span>
              ))}
              {game.categories.map((cat, i) => (
                <span key={i} className="bg-purple-500/10 text-purple-700 dark:text-purple-300 text-xs px-2.5 py-1 rounded-lg border border-purple-500/20 font-medium">
                  {categoryLabelFa(cat)}
                </span>
              ))}
            </div>
          </div>

        </div>

      </div>

      {/*
        Description, features, contents and specs.

        These used to be stacked in one very long card, so a story with real
        depth pushed everything below it out of reach and the page became an
        endless scroll. They are now TABS: the reader picks what they want and
        each panel is short. The story itself renders through <RichText>, which
        gives the headings, lists and emphasis editors actually type a visual
        hierarchy instead of one flat block of text.
      */}
      <div data-store-ui="panel" className="scroll-mt-28 bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl shadow-xs overflow-hidden">
        <div
          role="tablist"
          aria-label="اطلاعات محصول"
          onKeyDown={(e) => {
            // RTL: the right-hand arrow moves toward the preceding tab.
            const at = DETAIL_TAB_ORDER.indexOf(activeTab);
            if (e.key === 'ArrowLeft') {
              setActiveTab(DETAIL_TAB_ORDER[Math.min(at + 1, DETAIL_TAB_ORDER.length - 1)]);
            } else if (e.key === 'ArrowRight') {
              setActiveTab(DETAIL_TAB_ORDER[Math.max(at - 1, 0)]);
            }
          }}
          className="flex gap-1 sm:gap-1.5 overflow-x-auto border-b border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)]/50 px-2 sm:px-4 pt-2"
        >
          {detailTabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                role="tab"
                aria-selected={isActive}
                aria-controls={`detail-panel-${tab.key}`}
                id={`detail-tab-${tab.key}`}
                onClick={() => setActiveTab(tab.key)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-bold rounded-t-xl border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-purple-600 text-purple-700 dark:text-purple-300 bg-[var(--cs-surface)]'
                    : 'border-transparent text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface)]/60'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {DETAIL_TAB_ORDER.map(panel => (
        <div key={panel} hidden={activeTab !== panel}
          data-section-anchor={panel}
          id={`detail-panel-${panel}`}
          style={{ scrollMarginTop: '7rem' }}
          role="tabpanel"
          aria-labelledby={`detail-tab-${panel}`}
          className="p-5 sm:p-8"
        >
          <span id={{ story: 'about-game', features: 'game-features', contents: 'box-contents', specs: 'game-specs', reviews: 'game-reviews' }[panel]} aria-hidden="true" />
          {panel === 'story' &&
            (game.descriptionFa?.trim() ? (
              <RichText text={game.descriptionFa} />
            ) : (
              <p className="text-sm text-[var(--cs-text-muted)]">
                توضیحات این بازی هنوز ثبت نشده است.
              </p>
            ))}

          {panel === 'features' &&
            (game.featuresFa.length ? (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {game.featuresFa.map((f, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] px-3.5 py-3 text-xs sm:text-sm font-medium text-[var(--cs-text-secondary)]"
                  >
                    <Check className="w-4 h-4 mt-0.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--cs-text-muted)]">ویژگی‌ای برای این نسخه ثبت نشده است.</p>
            ))}

          {panel === 'contents' &&
            (game.contentsListFa.length ? (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {game.contentsListFa.map((c, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] px-3.5 py-3 text-xs sm:text-sm font-medium text-[var(--cs-text-secondary)]"
                  >
                    <Box className="w-4 h-4 mt-0.5 text-purple-600 dark:text-purple-400 shrink-0" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--cs-text-muted)]">فهرست محتویات این بازی ثبت نشده است.</p>
            ))}

          {panel === 'reviews' && (
            <ProductReviews
              initial={initialReviews}
              productId={game.id}
              productSlug={game.slug}
              onReviewsCount={setReviewsCount}
            />
          )}

          {panel === 'specs' && (
            <div className="space-y-5">
              {specRows.length ? (
                <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                  {specRows.map(row => (
                    <div
                      key={row.label}
                      className="rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] px-3.5 py-2.5"
                    >
                      <dt className="text-[11px] font-medium text-[var(--cs-text-muted)]">{row.label}</dt>
                      <dd className="mt-0.5 text-[13px] font-bold leading-6 text-[var(--cs-text)]">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}

              {/* Box Dimensions & Weight */}
              <div className="p-4 rounded-2xl bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] text-xs text-[var(--cs-text-muted)] flex flex-wrap items-center justify-between gap-4">
                <span className="font-bold text-[var(--cs-text-secondary)]">ابعاد و مشخصات فیزیکی جعبه:</span>
                <span>طول: {formatNumberFa(game.boxDimensions.lengthMm)} میلی‌متر</span>
                <span>عرض: {formatNumberFa(game.boxDimensions.widthMm)} میلی‌متر</span>
                <span>ارتفاع: {formatNumberFa(game.boxDimensions.heightMm)} میلی‌متر</span>
                <span>وزن: <strong className="text-purple-700 dark:text-purple-400 font-mono font-bold">{formatNumberFa(game.boxDimensions.weightGrams)} گرم</strong></span>
              </div>
            </div>
          )}
        </div>
        ))}
      </div>

    </div>
  );
};
