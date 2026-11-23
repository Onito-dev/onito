import { CampaignCommunity } from './CampaignCommunity';
import { CampaignQuotaCover } from './CampaignQuotaCover';
import { CatalogImage } from './CatalogImage';
import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Clock,
  Users,
  TrendingUp,
  ShieldCheck,
  CreditCard,
  Sparkles,
  Check,
  ChevronRight,
  Share2,
  Package,
  Info,
  Calendar,
  Building2,
  CheckCircle2,
  Percent,
  Plus,
  ArrowRight,
  Shield,
  Layers,
  HelpCircle,
  AlertTriangle,
  ZoomIn,
  Coins,
  FileText,
  BadgeCheck
} from 'lucide-react';
import { KickstarterCampaign, GameAddon, SelectedAddon, InstallmentPlanConfig, BoardGame } from '../types';
import { formatToman, calculateProgressPercentage, getDaysLeft, formatNumberFa, calculateInstallmentBreakdown, imageSrcSet } from '../lib/utils';
import { buildPlanCatalog, type PublicPaymentPlan } from '../lib/payment-plans';
import { ImageLightboxModal } from './ImageLightboxModal';
import { SavingsCard } from './SavingsCard';
import { PurchaseBenefits } from './PurchaseBenefits';
import { RichText } from './RichText';

interface CampaignDetailViewProps {
  campaign: KickstarterCampaign;
  /** Real installment plans from the backend; empty until they load. */
  paymentPlans?: PublicPaymentPlan[];
  appearance?: 'default' | 'preview';
  onBack: () => void;
  onPreorder?: (
    campaign: KickstarterCampaign,
    selectedAddons: SelectedAddon[],
    selectedPlan: InstallmentPlanConfig,
    quantity: number
  ) => void;
  // Fallbacks for backward compatibility
  onPledgeTier?: (campaign: KickstarterCampaign, tier: any) => void;
  onSelectPledgeTier?: (campaign: KickstarterCampaign, tier: any) => void;
  onViewVendor?: (vendorId: string) => void;
  onViewGame?: (gameId: string) => void;
}

export const CampaignDetailView: React.FC<CampaignDetailViewProps> = ({
  campaign,
  paymentPlans,
  appearance = 'default',
  onBack,
  onPreorder,
  onPledgeTier,
  onSelectPledgeTier,
  onViewVendor,
  onViewGame
}) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [quantity, setQuantity] = useState<number>(1);

  // REAL addons from the backend's public catalog (product_addons of the
  // campaign's linked product — managed in the admin/publisher panels). The
  // old code fell back to a hardcoded 4-item demo list when the payload had
  // no `availableAddons`, so customers were shown extras that did not exist
  // and could not be ordered. Empty state = honest «افزودنی‌ای ثبت نشده».
  const [realAddons, setRealAddons] = useState<GameAddon[]>([]);
  const [addonsLoaded, setAddonsLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    // Campaigns from the panels carry only `productId` (the linked product);
    // the embedded `game` exists only when the payload happens to include it.
    const productId = campaign.game?.id || campaign.gameId || campaign.productId;
    if (!productId) {
      setAddonsLoaded(true);
      return;
    }
    (async () => {
      try {
        const res = await fetch(`/api/products/${productId}/addons`);
        const body = (await res.json()) as { success?: boolean; data?: GameAddon[] };
        if (!cancelled && body.success && Array.isArray(body.data)) {
          setRealAddons(body.data);
        }
      } catch {
        // keep the empty list — the section hides or shows the honest empty note
      } finally {
        if (!cancelled) setAddonsLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [campaign.game?.id, campaign.gameId, campaign.productId]);

  const availableAddons: GameAddon[] = realAddons;

  // Selected Addons State (checkboxes)
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);

  // Base game price. The orders API prices a campaign line from the PRODUCT row
  // (the order carries campaignId, not a tier), so the embedded game's price is
  // the number that will actually be charged — display copy comes second.
  const basePriceToman =
    campaign.game?.priceToman ||
    campaign.basePriceToman ||
    campaign.tiers?.[0]?.priceToman ||
    0;

  // Installment plans come from the backend `payment_plans` table: these ARE the
  // ids the orders API validates and the EQUAL split it actually creates, so a
  // payload copy of the plans can no longer promise amounts the schedule won't
  // contain (see lib/payment-plans.ts). Cash is always first.
  //
  // A pre-order is the linked PRODUCT's sale, so the plans offered here follow
  // that product's «قابل خرید اقساطی» flag — the campaign's own switch is the
  // fallback for older records. Previously the campaign page listed every active
  // backend plan regardless of either flag.
  //
  // An OUT-OF-STOCK linked product must not advertise a payment schedule either:
  // when the product reports itself unavailable the page falls back to cash only
  // (the list used to render for ناموجود products that carried the flag).
  const supportsInstallments =
    (campaign.game?.installmentSupported ?? campaign.installmentSupported) &&
    campaign.game?.inStock !== false;
  const installmentPlans: InstallmentPlanConfig[] = useMemo(() => {
    if (!supportsInstallments) return buildPlanCatalog([]);
    const plans = paymentPlans ?? [];
    const allowed = campaign.game?.paymentPlanIds;
    const applicable =
      Array.isArray(allowed) && allowed.length > 0
        ? plans.filter((p) => allowed.includes(p.id))
        : Array.isArray(allowed) && allowed.length === 0
          ? []
          : plans;
    return buildPlanCatalog(applicable);
  }, [paymentPlans, supportsInstallments, campaign.game?.paymentPlanIds]);

  // Selected Installment Plan — defaults to the first real installment plan once
  // the backend list arrives, and falls back to cash when there is none.
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const currentPlan = installmentPlans.find(p => p.id === selectedPlanId)
    ?? installmentPlans.find(p => p.installmentCount > 1)
    ?? installmentPlans[0];

  // Toggle Addon Checkbox
  const handleToggleAddon = (addonId: string) => {
    setSelectedAddonIds(prev =>
      prev.includes(addonId) ? prev.filter(id => id !== addonId) : [...prev, addonId]
    );
  };

  // Selected Addons Objects & Price Calculation
  const selectedAddonsList: SelectedAddon[] = availableAddons
    .filter(a => selectedAddonIds.includes(a.id))
    .map(a => ({
      addonId: a.id,
      titleFa: a.titleFa,
      priceToman: a.priceToman
    }));

  const totalAddonsPrice = selectedAddonsList.reduce((sum, a) => sum + a.priceToman, 0);
  const singleUnitTotalNominal = basePriceToman + totalAddonsPrice;

  // ── What this pre-order is WORTH to the customer, in TOMAN ───────────
  // The cashback rate is the linked PRODUCT's (pinned by the backend; a
  // campaign inherits it like its price), so the card states exactly what the
  // wallet will receive as payments are approved. Add-ons are goods too, so the
  // amount follows the current selection — and everything is multiplied by the
  // chosen quantity, because the discount and the cashback are both earned per
  // unit that ships.
  const originalBasePriceToman =
    (campaign.game?.originalPriceToman && campaign.game.originalPriceToman > basePriceToman
      ? campaign.game.originalPriceToman
      : 0) ||
    (campaign.tiers?.[0]?.originalPriceToman &&
    (campaign.tiers?.[0]?.originalPriceToman ?? 0) > basePriceToman
      ? campaign.tiers?.[0]?.originalPriceToman ?? 0
      : 0);
  const discountPerUnitToman = originalBasePriceToman
    ? originalBasePriceToman - basePriceToman
    : 0;
  const discountAmount = discountPerUnitToman * quantity;
  const discountPercent = originalBasePriceToman
    ? Math.round((discountPerUnitToman / originalBasePriceToman) * 100)
    : 0;
  const cashbackPercent =
    currentPlan?.cashbackEnabled === false ? 0 : (campaign.cashbackPercent ?? campaign.game?.cashbackPercent ?? 0);
  const cashbackAmount =
    cashbackPercent > 0
      ? Math.round((singleUnitTotalNominal * quantity * cashbackPercent) / 100)
      : 0;
  const hasPromo = discountAmount > 0 || cashbackAmount > 0;
  // The whole selection before the campaign discount (game + add-ons, × qty).
  const originalTotalToman = originalBasePriceToman
    ? (originalBasePriceToman + totalAddonsPrice) * quantity
    : undefined;

  // Breakdown calculation for installments
  const breakdown = calculateInstallmentBreakdown(singleUnitTotalNominal, currentPlan);
  const payableTodayPerUnit = breakdown.advancePayableTodayToman;
  const grandPayableToday = payableTodayPerUnit * quantity;
  const grandTotalCost = breakdown.totalPayableToman * quantity;

  // Production quota. The target is whatever the publisher declared in the
  // panel and the tally is the LIVE pre-order count the backend computes from
  // real order lines (`preordersCount`) — never a demo constant. A campaign
  // with no declared target says «حدنصاب اعلام نشده» instead of inventing 150.
  const targetQuota = campaign.targetQuotaCount ?? 0;
  const hasQuotaTarget = targetQuota > 0;
  const preorderedUnits = campaign.preordersCount ?? 0;
  const backersCount = campaign.backersCount ?? 0;
  const quotaPercent = hasQuotaTarget
    ? Math.min(100, Math.round((preorderedUnits / targetQuota) * 100))
    : 0;
  const isQuotaReached = campaign.quotaReached || (hasQuotaTarget && preorderedUnits >= targetQuota);

  // Pre-order page copy from the DB (admin/publisher panels, new fields).
  // The built-in text stays as the fallback so existing campaigns render fine.
  const orderingGuideFa =
    campaign.orderingGuideFa?.trim() ||
    'قیمت پایه تولید ثابت است و شما تنها مبلغ پیش‌پرداخت را پرداخت می‌کنید. در صورت تمایل می‌توانید آیتم‌های اضافی مانند صفحه صحافی‌شده دوبل یا سکه‌های فلزی را انتخاب نمایید.';
  const productionProcessFa =
    campaign.productionProcessFa?.trim() ||
    'زمان‌بندی و آغاز هر مرحله را تولیدکننده در گزارش‌های تولید اعلام می‌کند.';
  // The production-target card's own copy, editable per campaign. Falls back to
  // the built-in wording so a campaign saved before this field existed — and a
  // campaign older than its first save in the panel — still reads correctly.
  const productionTargetFa =
    campaign.productionTargetFa?.trim() ||
    (hasQuotaTarget
      ? 'هدف این کمپین همان تعدادی است که ناشر اعلام کرده؛ با رسیدن شمار نسخه‌های پیش‌ثبت‌نام‌شده به آن، تولید قطعی می‌شود.'
      : 'این کمپین هنوز حدنصاب تولید اعلام‌شده‌ای ندارد؛ پیش‌ثبت‌نام شما ثبت می‌شود.');

  // Gallery images collection for zoom lightbox
  const galleryImages = [
    campaign.heroBanner,
    ...(campaign.prototypeImages || []),
    ...(campaign.game?.images.gallery || [])
  ].filter(Boolean);

  const activeImage = galleryImages[selectedImageIndex] || campaign.heroBanner;

  const handleShare = () => {
    navigator.clipboard?.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handlePreorderClick = () => {
    if (onPreorder) {
      onPreorder(campaign, selectedAddonsList, currentPlan, quantity);
    } else if (onPledgeTier) {
      // Fallback
      onPledgeTier(campaign, campaign.tiers?.[0] || { id: 'base', titleFa: campaign.titleFa, priceToman: basePriceToman });
    }
  };

  return (
    <div data-store-page="CampaignDetailView" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-in fade-in">

      {/* Lightbox Modal for Image Zoom */}
      <ImageLightboxModal
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        images={galleryImages}
        initialIndex={selectedImageIndex}
        title={campaign.titleFa}
      />

      {/* Top Header & Breadcrumbs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-4">
        <StoreLink href={"/kickstarter"}
          id="campaign-back-btn"
          onSelect={onBack}
          className="inline-flex items-center gap-1.5 min-h-11 text-xs sm:text-sm font-bold text-[var(--cs-text-muted)] hover:text-violet-600 dark:hover:text-violet-400 transition-colors bg-[var(--cs-surface)] px-3.5 py-2 rounded-xl border border-[var(--cs-border-subtle)]"
        >
          <ChevronRight className="w-4 h-4" />
          <span>بازگشت به کمپین‌های پیش‌ثبت‌نام</span>
        </StoreLink>

        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 min-w-0">
          {campaign.vendor && appearance !== 'preview' && (
            <StoreLink href={catalogPath('vendors', campaign.vendor || { id: campaign.vendorId })}
              onSelect={() => onViewVendor && onViewVendor(campaign.vendorId)}
              className="flex items-center gap-2 min-h-11 text-xs text-[var(--cs-text-secondary)] hover:text-violet-600 dark:hover:text-violet-400 bg-[var(--cs-surface)] px-3 py-1.5 rounded-xl border border-[var(--cs-border-subtle)] transition-colors"
            >
              <Building2 className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              <span>ناشر: {campaign.vendor.nameFa}</span>
            </StoreLink>
          )}

          <button
            onClick={handleShare}
            className="flex items-center gap-1.5 min-h-11 text-xs text-[var(--cs-text-secondary)] hover:text-[var(--cs-text)] bg-[var(--cs-surface)] px-3 py-1.5 rounded-xl border border-[var(--cs-border-subtle)] transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{copiedLink ? 'لینک کپی شد!' : 'اشتراک‌گذاری'}</span>
          </button>
        </div>
      </div>

      <nav aria-label="دسترسی سریع به بخش‌های پیش‌فروش" className="flex gap-2 overflow-x-auto rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-2 shadow-sm">
        <a href="#preorder-options" className="shrink-0 rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white hover:bg-violet-700">قیمت و ثبت پیش‌خرید</a>
        {([['#campaign-progress', 'پیشرفت پروژه'], ['#campaign-story', 'معرفی'], ['#campaign-updates', 'گزارش تولید'], ['#campaign-terms', 'شرایط'], ['#campaign-faq', 'پرسش‌ها']] as const).map(([href, label]) =>
          <a key={href} href={href} className="shrink-0 rounded-xl px-4 py-3 text-sm font-semibold text-[var(--cs-text-secondary)] hover:bg-[var(--cs-surface-raised)] hover:text-[var(--cs-text)]">{label}</a>
        )}
      </nav>

      {/* Main Grid Layout: Clean, Uncluttered 2-Column Structure.
          On a phone the single column used to be «media → quota → story → buy»,
          which put the price, the plan, the quantity and the CTA four screens
          below the fold. The left column is `contents` on mobile, so its three
          blocks become children of this flex column and their `order` can
          interleave with the purchase card: media, BUY, quota, story. From `lg`
          up it is the original 7/5 grid with the sticky purchase card. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">

        {/* Right Column (7 Cols on Desktop): Product Media, Target Quota Bar & Story */}
        <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-6">

          {/* Main Hero Image with Click to Zoom */}
          <div className="space-y-3 order-1 lg:order-none">
            <div
              id="campaign-main-image-container"
              onClick={() => setIsLightboxOpen(true)}
              className="relative aspect-video sm:aspect-[16/10] rounded-3xl overflow-hidden bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] shadow-2xl group cursor-zoom-in"
            >
              <CatalogImage
                src={activeImage}
                alt={`${campaign.titleFa} — تصویر اصلی`}
                width={1200}
                height={750}
                fetchPriority="high"
                srcSet={imageSrcSet(activeImage, [480, 800, 1200])}
                sizes="(min-width: 1024px) 55vw, 100vw"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
              {campaign.quotaReached && <CampaignQuotaCover />}

              {/* Zoom Hover Badge — decorative, so it only appears where there
                  is room for it next to the status badge. */}
              <div className="hidden sm:flex absolute top-4 left-4 bg-black/70 backdrop-blur-md text-[var(--cs-white)] text-xs font-bold px-3 py-1.5 rounded-full border border-white/20 items-center gap-1.5 opacity-90 group-hover:opacity-100 transition-opacity">
                <ZoomIn className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>برای بزرگ‌نمایی کلیک کنید</span>
              </div>

              {/* Status Badge */}
              {!campaign.quotaReached && <div className="absolute top-4 right-4 bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-black px-3.5 py-1 rounded-full shadow-lg flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" />
                <span>پروژه پیش‌ثبت‌نام و تولید</span>
              </div>}

              {/* Title overlay on bottom of image. Capped at two lines and
                  without the English title on a phone: a long Persian title
                  used to cover most of the artwork there. */}
              <div className="absolute bottom-3 sm:bottom-4 right-3 left-3 sm:right-4 sm:left-4 pointer-events-none">
                <span className="text-xs text-violet-600 dark:text-violet-400 font-bold block mb-1 truncate">
                  {campaign.vendor?.nameFa || 'استودیو بازی‌سازی'}
                </span>
                <h1 className="text-lg sm:text-2xl font-black text-white leading-snug drop-shadow-md line-clamp-2 sm:line-clamp-none">
                  {campaign.titleFa}
                </h1>
                <p className="hidden sm:block text-xs text-gray-300 font-mono drop-shadow">
                  {campaign.titleEn}
                </p>
              </div>
            </div>

            {/* Thumbnail Gallery (Clickable) */}
            {galleryImages.length > 1 && (
              <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-thin">
                {galleryImages.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setSelectedImageIndex(idx)}
                    onDoubleClick={() => setIsLightboxOpen(true)}
                    className={`relative w-20 h-16 sm:w-24 sm:h-18 rounded-2xl overflow-hidden border-2 shrink-0 bg-[var(--cs-surface)] transition-all ${
                      selectedImageIndex === idx
                        ? 'border-violet-500 scale-95 shadow-lg shadow-violet-500/30'
                        : 'border-[var(--cs-border-subtle)] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <CatalogImage
                      src={img}
                      alt={`${campaign.titleFa} — نمای ${idx + 1}`}
                      loading="lazy"
                      decoding="async"
                      width={320}
                      height={320}
                      srcSet={imageSrcSet(img, [160, 320])}
                      sizes="96px"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quota Progress Card: روند حدنصاب تولید محصول */}
          <div data-store-ui="panel" id="campaign-progress" className="scroll-mt-28 order-3 lg:order-none bg-gradient-to-br from-amber-500/[0.08] to-[var(--cs-surface)] p-5 sm:p-6 rounded-3xl border border-amber-500/25 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-violet-500/20 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--cs-text)]">حد نصاب تولید</h3>
                  <span className="text-[11px] text-[var(--cs-text-muted)]">پیشرفت بر اساس تعداد نسخه‌های پیش‌سفارش‌شده</span>
                </div>
              </div>

              <span className={`text-xs font-bold px-3 py-1 rounded-full border ${
                isQuotaReached
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/30'
              }`}>
                {isQuotaReached ? 'حد نصاب تکمیل شد' : 'در حال پیش‌ثبت‌نام'}
              </span>
            </div>

            {/* Progress Bar — the width is the real tally, with no minimum:
                an empty campaign must look empty. */}
            <div className="space-y-2">
              <div className="w-full bg-[var(--cs-surface-high)] h-3.5 rounded-full overflow-hidden p-0.5 border border-[var(--cs-border-subtle)]">
                <div
                  className="bg-gradient-to-r from-amber-500 via-amber-400 to-amber-300 h-full rounded-full transition-all duration-1000 shadow-lg shadow-amber-500/40"
                  style={{ width: `${quotaPercent}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-bold">
                <span className="text-[var(--cs-text)]">
                  {formatNumberFa(preorderedUnits)} نسخه پیش‌ثبت‌نام شده
                  {backersCount > 0 && (
                    <span className="text-[var(--cs-text-muted)] font-medium"> · {formatNumberFa(backersCount)} حامی</span>
                  )}
                </span>
                <span className="text-amber-600 dark:text-amber-400 font-mono">
                  {hasQuotaTarget
                    ? `${formatNumberFa(quotaPercent)}٪ از هدف (${formatNumberFa(targetQuota)} نسخه)`
                    : 'حدنصاب هنوز اعلام نشده'}
                </span>
              </div>

              {/* The publisher's own description of this campaign's target
                  (productionTargetFa), then where the number comes from —
                  pre-orders are counted live from the site's orders, not from a
                  stored counter. */}
              <p className="text-[11px] text-[var(--cs-text-muted)] leading-relaxed whitespace-pre-line">
                {productionTargetFa}
              </p>
              <p className="text-[11px] text-[var(--cs-text-muted)] leading-relaxed">
                آمار بالا زنده است: مجموع نسخه‌های سفارش‌های ثبت‌شده در سایت (سفارش‌های لغوشده شمرده نمی‌شوند).
              </p>
            </div>

            {/* Quota Rule Callout — copy from the campaign row (orderingGuideFa) */}
            <div className="bg-[var(--cs-surface-raised)] p-3.5 rounded-2xl border border-[var(--cs-border-subtle)] text-xs text-[var(--cs-text-secondary)] flex items-start gap-2.5 leading-relaxed">
              <Info className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
              <p>
                <strong className="text-[var(--cs-text)]">نحوه سفارش:</strong> {orderingGuideFa}
              </p>
            </div>
          </div>

          {/* Story & Production Details Section */}
          <div data-store-ui="panel" id="campaign-story" className="scroll-mt-28 order-4 lg:order-none bg-[var(--cs-surface)] p-6 sm:p-8 rounded-3xl border border-[var(--cs-border-subtle)] space-y-6">
            <h3 className="text-base sm:text-lg font-bold text-[var(--cs-text)] flex items-center gap-2 border-b border-[var(--cs-border-subtle)] pb-3">
              <FileText className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>داستان و معرفی این پروژه</span>
            </h3>

            {campaign.summaryFa?.trim() && (
              <p className="text-sm text-[var(--cs-text-secondary)] leading-relaxed font-medium">
                {campaign.summaryFa}
              </p>
            )}

            {/* The FULL project story, not just the summary: it is written in
                the same small Markdown subset as a product description (###
                headings, - lists, **bold**), so it renders through <RichText>
                instead of one wall of plain text — that is where the page was
                thin, and it keeps the buy card free of extra prose. */}
            {campaign.storyFa?.trim() && <RichText text={campaign.storyFa} />}

            {/* روند تولید — editable per campaign (productionProcessFa) */}
            <div className="bg-[var(--cs-surface-raised)] p-4 rounded-2xl border border-[var(--cs-border-subtle)] text-xs sm:text-sm text-[var(--cs-text-secondary)] leading-relaxed whitespace-pre-line flex items-start gap-2.5">
              <Calendar className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-[var(--cs-text)] mb-1">روند تولید:</strong>
                {productionProcessFa}
              </div>
            </div>

            {/* Timeline Stages */}
            {campaign.productionTimelineFa && campaign.productionTimelineFa.length > 0 && (
              <div className="pt-4 border-t border-[var(--cs-border-subtle)] space-y-3">
                <h4 className="text-xs font-bold text-violet-600 dark:text-violet-400 flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span>مراحل زمان‌بندی و تحویل تولید</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {campaign.productionTimelineFa.map((t, idx) => (
                    <div key={idx} className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-[var(--cs-border-subtle)] space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[var(--cs-text)]">{t.title}</span>
                        <span className="text-[10px] text-violet-600 dark:text-violet-400 font-mono">{t.month}</span>
                      </div>
                      <p className="text-[11px] text-[var(--cs-text-muted)] leading-normal">{t.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="order-4 lg:order-none min-w-0"><CampaignCommunity campaign={campaign} /></div>
        </div>

        {/* Left Column (5 Cols on Desktop): Clean, Direct Purchase & Installment Card.
            On mobile this is `order-2`: right under the hero, above the quota
            and the story. */}
        <div className="order-2 lg:order-none min-w-0 lg:col-span-5 space-y-6 lg:sticky lg:top-24">

          <div data-store-ui="panel" id="preorder-options" className="scroll-mt-28 bg-[var(--cs-surface)] p-6 sm:p-7 rounded-3xl border border-violet-500/30 shadow-sm space-y-6">

            {/* Step 1: Base Game Price */}
            <div className="border-b border-[var(--cs-border-subtle)] pb-4">
              <span className="text-[11px] font-bold text-[var(--cs-text-muted)] block mb-1">
                ۱. قیمت پایه بازی اصلی:
              </span>
              {/* Market price before the campaign discount sits ABOVE the price
                  being charged, so the offer reads top-down, and it is one step
                  below that price so it never competes with the real number. */}
              {discountAmount > 0 && originalBasePriceToman > 0 && (
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[var(--cs-text-muted)]">قیمت بازار (بدون تخفیف کمپین):</span>
                  <span className="text-lg sm:text-xl font-black text-[var(--cs-text-secondary)] line-through decoration-rose-500/70 decoration-2 font-mono">
                    {formatToman(originalBasePriceToman)}
                  </span>
                  {/* The chips right below say the same thing WITH the amount,
                      so on a phone this duplicate percentage stays out. */}
                  <span className="hidden sm:inline-block text-xs font-black px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                    {formatNumberFa(discountPercent)}٪ تخفیف
                  </span>
                </div>
              )}

              <h2 className="text-xl sm:text-2xl font-black text-[var(--cs-text)]">
                {formatToman(basePriceToman)}
              </h2>
            </div>

            {/* Advertising block — loud on purpose: the discount and the
                cashback are the first numbers under the base price. */}
            {appearance !== 'preview' && hasPromo && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {discountAmount > 0 && (
                  <div className="flex items-center gap-3 rounded-2xl border border-rose-500/30 bg-gradient-to-l from-rose-500/15 via-rose-500/10 to-amber-500/10 px-4 py-3 shadow-sm">
                    <span className="shrink-0 rounded-xl bg-gradient-to-br from-rose-600 to-red-600 px-2.5 py-1.5 text-sm font-black text-white shadow-md shadow-rose-600/30">
                      ٪{formatNumberFa(discountPercent)}
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-xs font-black text-rose-700 dark:text-rose-300">
                        تخفیف پیش‌خرید
                      </strong>
                      <span className="block text-[11px] font-bold text-[var(--cs-text-secondary)] mt-0.5">
                        {formatToman(discountAmount)} کمتر از قیمت اصلی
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

            {/* Step 2: Optional Add-ons Checkboxes — real product_addons rows */}
            {(availableAddons.length > 0 || !addonsLoaded) && (
              <div className="flex flex-col gap-4 border-b border-[var(--cs-border-subtle)] pb-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--cs-text-secondary)] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    <span>۲. افزودنی‌های اختیاری (انتخاب دلخواه):</span>
                  </span>
                  <span className="text-[10px] text-[var(--cs-text-muted)]">اختیاری</span>
                </div>

                {availableAddons.length === 0 && (
                  <p className="text-[11px] text-[var(--cs-text-muted)] py-1">
                    در حال دریافت افزودنی‌ها…
                  </p>
                )}

                <div className="grid gap-3">
                  {availableAddons.map((addon) => {
                    const isChecked = selectedAddonIds.includes(addon.id);
                    return (
                      <div
                        key={addon.id}
                        role="checkbox"
                        aria-checked={isChecked}
                        tabIndex={0}
                        onClick={() => handleToggleAddon(addon.id)}
                        onKeyDown={(e) => {
                          // The whole row is the control, so it must answer the
                          // keyboard too — the real <input> is decoration here.
                          if (e.key === ' ' || e.key === 'Enter') {
                            e.preventDefault();
                            handleToggleAddon(addon.id);
                          }
                        }}
                        className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 select-none ${
                          isChecked
                            ? 'bg-violet-500/10 border-violet-500/60 shadow-md shadow-violet-600/20'
                            : 'bg-[var(--cs-surface-raised)] border-[var(--cs-border-subtle)] hover:border-[var(--cs-border-medium)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          readOnly
                          tabIndex={-1}
                          aria-hidden="true"
                          className="pointer-events-none w-4 h-4 mt-0.5 rounded text-violet-600 focus:ring-violet-500 bg-[var(--cs-canvas)] border-[var(--cs-border-medium)] shrink-0 cursor-pointer"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                            <span className="text-xs font-bold text-[var(--cs-text)] line-clamp-2">
                              {addon.titleFa}
                            </span>
                            <span className="text-xs font-black text-violet-600 dark:text-violet-400 font-mono shrink-0">
                              +{formatToman(addon.priceToman)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--cs-text-muted)] mt-0.5 line-clamp-2 leading-relaxed">
                            {addon.descriptionFa}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 3: Installment Plan Selection (Applied Right on this Game) */}
            <div className="flex flex-col gap-4 border-b border-[var(--cs-border-subtle)] pb-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--cs-text-secondary)] flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  <span>۳. شرایط و نحوه پرداخت:</span>
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {installmentPlans.map((plan) => {
                  const isSelected = currentPlan?.id === plan.id;
                  const planBreakdown = calculateInstallmentBreakdown(singleUnitTotalNominal, plan);

                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedPlanId(plan.id)}
                      aria-pressed={isSelected}
                      // NOTE: deliberately NOT bg-violet-*/bg-purple-* — the
                      // global `button[class*=bg-violet-]` rule paints every
                      // such button (and ALL its children) pure white, which
                      // made this card's text unreadable in the light theme.
                      // The selected tint comes from the CSS variables below.
                      style={
                        isSelected
                          ? { background: 'color-mix(in srgb, var(--cs-surface-high) 55%, transparent)', boxShadow: 'var(--shadow-md)' }
                          : undefined
                      }
                      className={`min-h-14 p-4 rounded-2xl border text-right transition-all flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${
                        isSelected
                          ? 'border-violet-500 text-[var(--cs-text)]'
                          : 'bg-[var(--cs-surface-raised)] border-[var(--cs-border-subtle)] text-[var(--cs-text)] hover:border-[var(--cs-border-medium)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isSelected ? 'border-violet-400 bg-violet-500' : 'border-[var(--cs-text-muted)]'
                        }`}>
                          {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <strong className="text-xs font-black text-[var(--cs-text)]">{plan.title}</strong>
                            {plan.cashbackEnabled === false && <span className="text-[11px] text-[var(--cs-text-muted)]">بدون کش‌بک</span>}
                            {plan.badgeText && (
                              <span className="text-[9px] bg-violet-500/20 text-violet-600 dark:text-violet-400 px-1.5 py-0.2 rounded font-bold">
                                {plan.badgeText}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-[var(--cs-text-secondary)] block mt-0.5">
                            پیش‌پرداخت امروز: <strong className="text-violet-700 dark:text-violet-400 font-mono">{formatToman(planBreakdown.advancePayableTodayToman)}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="text-left font-mono text-[11px]">
                        {plan.installmentCount === 1 ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold">تسویه ۱۰۰٪</span>
                        ) : (
                          <span className="text-[var(--cs-text-secondary)] font-bold">{plan.installmentCount} مرحله</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Installment Stages Breakdown Table */}
              {breakdown.stages.length > 1 && (
                <div className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-[var(--cs-border-subtle)] space-y-1.5 text-[11px]">
                  <span className="text-[10px] font-bold text-[var(--cs-text-muted)] block mb-1">
                    جدول سررسید و مراحل پرداخت طرح انتخابی:
                  </span>
                  {breakdown.stages.map((st) => (
                    <div key={st.stageNumber} className="flex items-start justify-between gap-2 text-[var(--cs-text)] py-0.5">
                      <span className="flex items-start gap-1.5 min-w-0">
                        <span className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${st.isCurrentStage ? 'bg-violet-600' : 'bg-[var(--cs-text-muted)]'}`} />
                        <span className="text-start">{st.stageName} ({st.dueDateDescription})</span>
                      </span>
                      <span className="font-mono font-bold text-[var(--cs-text)] shrink-0">
                        {formatToman(st.amountToman * quantity)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quantity Selector & Summary */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[var(--cs-text-muted)]">
                <span>تعداد سفارش:</span>
                <div className="flex items-center gap-3 bg-[var(--cs-surface-raised)] p-1.5 rounded-xl border border-[var(--cs-border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setQuantity(prev => Math.max(1, prev - 1))}
                    aria-label="کاهش تعداد"
                    className="w-10 h-10 lg:w-8 lg:h-8 rounded-lg bg-[var(--cs-surface-high)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text)] flex items-center justify-center font-bold text-base lg:text-sm transition-colors"
                  >
                    -
                  </button>
                  <span className="font-bold text-[var(--cs-text)] font-mono text-sm w-5 text-center">
                    {formatNumberFa(quantity)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(prev => prev + 1)}
                    aria-label="افزایش تعداد"
                    className="w-10 h-10 lg:w-8 lg:h-8 rounded-lg bg-[var(--cs-surface-high)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text)] flex items-center justify-center font-bold text-base lg:text-sm transition-colors"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Live Pricing Breakdown */}
              <div className="bg-[var(--cs-surface-deep)] p-4 rounded-2xl border border-[var(--cs-border-subtle)] space-y-2 text-xs">
                <div className="flex justify-between text-[var(--cs-text-muted)]">
                  <span>قیمت کل بازی و افزودنی‌ها:</span>
                  <span className="font-mono text-[var(--cs-text-secondary)]">{formatToman(singleUnitTotalNominal * quantity)}</span>
                </div>
                {breakdown.interestAmountToman > 0 && (
                  <div className="flex justify-between text-[var(--cs-text-muted)]">
                    <span>هزینهٔ پرداخت اقساطی:</span>
                    <span className="font-mono text-green-600 dark:text-green-400">+{formatToman(breakdown.interestAmountToman * quantity)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-2 border-t border-[var(--cs-border-subtle)] text-[var(--cs-text)]">
                  <span className="font-bold">مبلغ پیش‌پرداخت امروز:</span>
                  <div className="text-right">
                    <span className="text-xl sm:text-2xl font-black text-violet-600 dark:text-violet-400 font-mono block">
                      {formatToman(grandPayableToday)}
                    </span>
                    {breakdown.stages.length > 1 && (
                      <span className="text-[10px] text-[var(--cs-text-muted)] block font-mono">
                        (مجموع کل تعهد اقساط: {formatToman(grandTotalCost)})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* One gold card under the payment breakdown: discount +
                  cashback in a single number, breakdown in parentheses. */}
              {appearance === 'preview' ? <PurchaseBenefits discountToman={Math.max(0, originalTotalToman - singleUnitTotalNominal * quantity)} cashbackToman={cashbackAmount} cashbackPercent={cashbackPercent} /> : (<SavingsCard
                priceToman={singleUnitTotalNominal * quantity}
                originalPriceToman={originalTotalToman}
                cashbackToman={cashbackAmount}
                cashbackRatePercent={cashbackPercent}
                installmentCostToman={breakdown.interestAmountToman * quantity}
                priceLabel="قیمت بازی و افزودنی‌ها"
              />)}

              {/* Main Pre-order CTA */}
              <button data-store-ui="primary"
                id="submit-preorder-btn"
                type="button"
                onClick={handlePreorderClick}
                className="w-full bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-black font-black py-4 px-6 rounded-2xl shadow-xl shadow-amber-950/40 text-sm transition-transform active:scale-98 flex items-center justify-center gap-2"
              >
                {/* Wording follows the shop's own CTA. The amount being charged
                    is right above this button (and it moves with the plan, the
                    add-ons and the quantity), so repeating it here only made
                    the button harder to scan. */}
                <span>افزودن به سبد خرید</span>
                <ArrowRight className="w-4 h-4 rotate-180" />
              </button>

              <div className="flex items-center justify-center gap-2 text-[11px] text-[var(--cs-text-muted)] pt-1">
                <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{appearance === 'preview' ? 'پرداخت مستقیم به ناشر یا استفاده از موجودی کیف پول' : 'امکان واریز مستقیم کارت‌به‌کارت به حساب ناشر یا درگاه آنلاین'}</span>
              </div>

            </div>

          </div>

        </div>

      </div>

    </div>
  );
};
