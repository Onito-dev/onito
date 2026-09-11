import React, { useState } from 'react';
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
import { formatToman, calculateProgressPercentage, getDaysLeft, formatNumberFa, calculateInstallmentBreakdown } from '../lib/utils';
import { ImageLightboxModal } from './ImageLightboxModal';

interface CampaignDetailViewProps {
  campaign: KickstarterCampaign;
  onBack: () => void;
  onPreorder?: (
    campaign: KickstarterCampaign,
    selectedAddons: SelectedAddon[],
    selectedPlan: InstallmentPlanConfig,
    quantity: number
  ) => void;
  // Fallbacks for backward compatibility
  onPledgeTier?: (campaign: KickstarterCampaign, tier: any, includeSleeves?: boolean) => void;
  onSelectPledgeTier?: (campaign: KickstarterCampaign, tier: any, includeSleeves?: boolean) => void;
  onViewVendor?: (vendorId: string) => void;
  onViewGame?: (gameId: string) => void;
  onOpenSleeveAdvisor?: (game: BoardGame) => void;
}

export const CampaignDetailView: React.FC<CampaignDetailViewProps> = ({
  campaign,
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

  // Available addons for this campaign (excluding sleeves)
  const availableAddons: GameAddon[] = (campaign.availableAddons || [
    {
      id: 'addon_cloth_board',
      titleFa: 'برد اضافه صحافی‌شده دوبل لوکس (Board Extension)',
      priceToman: 500000,
      descriptionFa: 'صفحه بازی بزرگتر با روکش کتان ضخیم ۳ میلی‌متری و لبه‌های دوخته‌شده ضد سایش.',
      category: 'deluxe'
    },
    {
      id: 'addon_gods_miniatures',
      titleFa: 'پک مینیاتورهای اختصاصی رزینی (High-Detail Miniatures)',
      priceToman: 650000,
      descriptionFa: 'شامل فیگورهای رزینی با جزییات بالا و کارت‌های قوانین اختصاصی.',
      category: 'component'
    },
    {
      id: 'addon_metal_coins',
      titleFa: 'مجموعه سکه‌ها و توکن‌های فلزی سنگین + کیسه مخمل',
      priceToman: 320000,
      descriptionFa: 'جایگزین توکن‌های مقوایی با سکه‌های آلیاژ برنج سنگین و طرح برجسته.',
      category: 'component'
    },
    {
      id: 'addon_dice_tower',
      titleFa: 'برج تاس چوبی دست‌ساز و سینی تاس مغناطیسی',
      priceToman: 240000,
      descriptionFa: 'برج پرتاب تاس تاشو با چوب راش و پوشش مخمل داخلی ضد صدا.',
      category: 'deluxe'
    }
  ]).filter(a => a.category !== 'sleeves' && !a.titleFa.includes('اسلیو'));

  // Selected Addons State (checkboxes)
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);

  // Base Game Price (Fixed single base price)
  const basePriceToman = campaign.basePriceToman || campaign.tiers?.[0]?.priceToman || 2850000;

  // Available Installment Plans
  const installmentPlans: InstallmentPlanConfig[] = campaign.installmentPlans?.length > 0
    ? campaign.installmentPlans
    : [
        {
          id: 'plan_cash_discount',
          title: 'پرداخت نقدی',
          installmentCount: 1,
          interestRatePercent: 0,
          descriptionFa: 'تسویه کامل نقدی',
          badgeText: 'نقدی',
          stages: [
            { stageNumber: 1, stageName: 'پرداخت نقدی', percentage: 100, dueDateDescription: 'هنگام ثبت سفارش', isCurrentStage: true }
          ]
        },
        {
          id: 'plan_2stage_50',
          title: 'اقساط ۲ مرحله‌ای',
          installmentCount: 2,
          interestRatePercent: 0,
          descriptionFa: 'پرداخت در ۲ قسط',
          badgeText: 'اقساط',
          stages: [
            { stageNumber: 1, stageName: 'قسط اول (۵۰٪)', percentage: 50, dueDateDescription: 'امروز هنگام پیش‌ثبت‌نام', isCurrentStage: true },
            { stageNumber: 2, stageName: 'قسط دوم (۵۰٪)', percentage: 50, dueDateDescription: 'همزمان با شروع تولید' }
          ]
        },
        {
          id: 'plan_3stage_kickstarter',
          title: 'اقساط ۳ مرحله‌ای',
          installmentCount: 3,
          interestRatePercent: 0,
          descriptionFa: 'پرداخت در ۳ قسط',
          badgeText: 'اقساط',
          stages: [
            { stageNumber: 1, stageName: 'قسط اول (۴۰٪)', percentage: 40, dueDateDescription: 'امروز هنگام پیش‌ثبت‌نام', isCurrentStage: true },
            { stageNumber: 2, stageName: 'قسط دوم (۳۰٪)', percentage: 30, dueDateDescription: 'زمان اتمام چاپ و تولید' },
            { stageNumber: 3, stageName: 'قسط سوم (۳۰٪)', percentage: 30, dueDateDescription: 'زمان تحویل و ارسال' }
          ]
        },
        {
          id: 'plan_snappay_4month',
          title: 'اقساط ۴ مرحله‌ای',
          installmentCount: 4,
          interestRatePercent: 0,
          descriptionFa: 'پرداخت در ۴ قسط مساوی',
          badgeText: 'اقساط',
          stages: [
            { stageNumber: 1, stageName: 'قسط اول (۲۵٪)', percentage: 25, dueDateDescription: 'امروز', isCurrentStage: true },
            { stageNumber: 2, stageName: 'قسط دوم (۲۵٪)', percentage: 25, dueDateDescription: '۳۰ روز بعد' },
            { stageNumber: 3, stageName: 'قسط سوم (۲۵٪)', percentage: 25, dueDateDescription: '۶۰ روز بعد' },
            { stageNumber: 4, stageName: 'قسط چهارم (۲۵٪)', percentage: 25, dueDateDescription: '۹۰ روز بعد' }
          ]
        }
      ];

  // Selected Installment Plan
  const [selectedPlanId, setSelectedPlanId] = useState<string>(installmentPlans[1]?.id || installmentPlans[0].id);
  const currentPlan = installmentPlans.find(p => p.id === selectedPlanId) || installmentPlans[0];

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

  // Breakdown calculation for installments
  const breakdown = calculateInstallmentBreakdown(singleUnitTotalNominal, currentPlan);
  const payableTodayPerUnit = breakdown.advancePayableTodayToman;
  const grandPayableToday = payableTodayPerUnit * quantity;
  const grandTotalCost = breakdown.totalPayableToman * quantity;

  // Quota calculation
  const targetQuota = campaign.targetQuotaCount || 150;
  const currentPreorders = campaign.currentPreordersCount || campaign.backersCount || 118;
  const quotaPercent = Math.min(100, Math.round((currentPreorders / targetQuota) * 100));
  const isQuotaReached = currentPreorders >= targetQuota;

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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-in fade-in">

      {/* Lightbox Modal for Image Zoom */}
      <ImageLightboxModal
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        images={galleryImages}
        initialIndex={selectedImageIndex}
        title={campaign.titleFa}
      />

      {/* Top Header & Breadcrumbs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-4">
        <button
          id="campaign-back-btn"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-gray-400 hover:text-violet-600 dark:hover:text-violet-400 transition-colors bg-[var(--cs-surface)] px-3.5 py-2 rounded-xl border border-white/10"
        >
          <ChevronRight className="w-4 h-4" />
          <span>بازگشت به کمپین‌های پیش‌ثبت‌نام</span>
        </button>

        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 min-w-0">
          {campaign.vendor && (
            <button
              onClick={() => onViewVendor && onViewVendor(campaign.vendorId)}
              className="flex items-center gap-2 text-xs text-gray-300 hover:text-violet-600 dark:hover:text-violet-400 bg-[var(--cs-surface)] px-3 py-1.5 rounded-xl border border-white/10 transition-colors"
            >
              <Building2 className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              <span>ناشر: {campaign.vendor.nameFa}</span>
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

      {/* Main Grid Layout: Clean, Uncluttered 2-Column Structure */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

        {/* Right Column (7 Cols on Desktop): Product Media, Target Quota Bar & Story */}
        <div className="lg:col-span-7 space-y-6">

          {/* Main Hero Image with Click to Zoom */}
          <div className="space-y-3">
            <div
              id="campaign-main-image-container"
              onClick={() => setIsLightboxOpen(true)}
              className="relative aspect-video sm:aspect-[16/10] rounded-3xl overflow-hidden bg-[var(--cs-surface)] border border-white/10 shadow-2xl group cursor-zoom-in"
            >
              <img
                src={activeImage}
                alt={campaign.titleFa}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />

              {/* Zoom Hover Badge */}
              <div className="absolute top-4 left-4 bg-black/70 backdrop-blur-md text-[var(--cs-white)] text-xs font-bold px-3 py-1.5 rounded-full border border-white/20 flex items-center gap-1.5 opacity-90 group-hover:opacity-100 transition-opacity">
                <ZoomIn className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>برای بزرگ‌نمایی کلیک کنید</span>
              </div>

              {/* Status Badge */}
              <div className="absolute top-4 right-4 bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-black px-3.5 py-1 rounded-full shadow-lg flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" />
                <span>پروژه پیش‌ثبت‌نام و تولید</span>
              </div>

              {/* Title overlay on bottom of image */}
              <div className="absolute bottom-4 right-4 left-4 pointer-events-none">
                <span className="text-xs text-violet-600 dark:text-violet-400 font-bold block mb-1">
                  {campaign.vendor?.nameFa || 'استودیو بازی‌سازی'}
                </span>
                <h1 className="text-xl sm:text-2xl font-black text-white leading-snug drop-shadow-md">
                  {campaign.titleFa}
                </h1>
                <p className="text-xs text-gray-300 font-mono drop-shadow">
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
                        : 'border-white/10 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={img} alt={`نمای ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quota Progress Card: روند حدنصاب تولید محصول */}
          <div className="bg-gradient-to-br from-amber-500/[0.05] to-[var(--cs-surface)] p-5 sm:p-6 rounded-3xl border border-amber-500/15 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-violet-500/20 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">روند حدنصاب تولید (Production Target)</h3>
                  <span className="text-[11px] text-gray-400">با تکمیل حدنصاب، خط تولید بلافاصله آغاز به کار می‌کند</span>
                </div>
              </div>

              <span className={`text-xs font-bold px-3 py-1 rounded-full border ${
                isQuotaReached
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/30'
              }`}>
                {isQuotaReached ? 'حدنصاب تکمیل شد • در حال تولید' : 'در حال پیش‌ثبت‌نام'}
              </span>
            </div>

            {/* Progress Bar */}
            <div className="space-y-2">
              <div className="w-full bg-[var(--cs-surface-high)] h-3.5 rounded-full overflow-hidden p-0.5 border border-white/5">
                <div
                  className="bg-gradient-to-r from-amber-500 via-amber-400 to-amber-300 h-full rounded-full transition-all duration-1000 shadow-lg shadow-amber-500/40"
                  style={{ width: `${Math.min(100, Math.max(8, quotaPercent))}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-white">
                  {formatNumberFa(currentPreorders)} پیش‌ثبت‌نام شده
                </span>
                <span className="text-amber-400 font-mono">
                  {quotaPercent}٪ از هدف ({formatNumberFa(targetQuota)} نسخه)
                </span>
              </div>
            </div>

            {/* Quota Rule Callout */}
            <div className="bg-[var(--cs-surface-raised)] p-3.5 rounded-2xl border border-white/5 text-xs text-gray-300 flex items-start gap-2.5 leading-relaxed">
              <Info className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
              <p>
                <strong className="text-white">نحوه سفارش:</strong> قیمت پایه تولید ثابت است و شما تنها مبلغ پیش‌پرداخت را پرداخت می‌کنید. در صورت تمایل می‌توانید آیتم‌های اضافی مانند صفحه صحافی‌شده دوبل یا سکه‌های فلزی را انتخاب نمایید.
              </p>
            </div>
          </div>

          {/* Story & Production Details Section */}
          <div className="bg-[var(--cs-surface)] p-6 sm:p-8 rounded-3xl border border-white/5 space-y-6">
            <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2 border-b border-white/5 pb-3">
              <FileText className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>داستان و معرفی این پروژه</span>
            </h3>

            <div className="text-xs sm:text-sm text-gray-300 leading-relaxed whitespace-pre-line space-y-4">
              {campaign.summaryFa}
            </div>

            {/* Timeline Stages */}
            {campaign.productionTimelineFa && campaign.productionTimelineFa.length > 0 && (
              <div className="pt-4 border-t border-white/5 space-y-3">
                <h4 className="text-xs font-bold text-violet-600 dark:text-violet-400 flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span>مراحل زمان‌بندی و تحویل تولید</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {campaign.productionTimelineFa.map((t, idx) => (
                    <div key={idx} className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-white/5 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-white">{t.title}</span>
                        <span className="text-[10px] text-violet-600 dark:text-violet-400 font-mono">{t.month}</span>
                      </div>
                      <p className="text-[11px] text-gray-400 leading-normal">{t.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

        </div>

        {/* Left Column (5 Cols on Desktop): Clean, Direct Purchase & Installment Card */}
        <div className="min-w-0 lg:col-span-5 space-y-6 lg:sticky lg:top-24">

          <div className="bg-[var(--cs-surface)] p-6 sm:p-7 rounded-3xl border border-violet-500/30 shadow-2xl space-y-6">

            {/* Step 1: Base Game Price */}
            <div className="border-b border-white/10 pb-4">
              <span className="text-[11px] font-bold text-gray-400 block mb-1">
                ۱. قیمت پایه بازی اصلی (تولید استاندارد ثابت):
              </span>
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  {formatToman(basePriceToman)}
                </h2>
                <span className="text-xs text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20">
                  قیمت مصوب تولید
                </span>
              </div>
            </div>

            {/* Step 2: Optional Add-ons Checkboxes */}
            {availableAddons.length > 0 && (
              <div className="space-y-3 border-b border-white/10 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-200 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    <span>۲. افزودنی‌های اختیاری (انتخاب دلخواه):</span>
                  </span>
                  <span className="text-[10px] text-gray-400">اختیاری</span>
                </div>

                <div className="space-y-2.5">
                  {availableAddons.map((addon) => {
                    const isChecked = selectedAddonIds.includes(addon.id);
                    return (
                      <div
                        key={addon.id}
                        onClick={() => handleToggleAddon(addon.id)}
                        className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 select-none ${
                          isChecked
                            ? 'bg-violet-500/10 border-violet-500/60 shadow-md shadow-violet-600/20'
                            : 'bg-[var(--cs-surface-raised)] border-white/5 hover:border-white/20'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}} // Handled by parent div
                          className="w-4 h-4 mt-0.5 rounded text-violet-600 focus:ring-violet-500 bg-[var(--cs-canvas)] border-white/20 shrink-0 cursor-pointer"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {addon.titleFa}
                            </span>
                            <span className="text-xs font-black text-violet-600 dark:text-violet-400 font-mono shrink-0">
                              +{formatToman(addon.priceToman)}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-2 leading-relaxed">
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
            <div className="space-y-3 border-b border-white/10 pb-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-gray-200 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  <span>۳. شرایط و نحوه پرداخت (مستقل برای این بازی):</span>
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {installmentPlans.map((plan) => {
                  const isSelected = selectedPlanId === plan.id;
                  const planBreakdown = calculateInstallmentBreakdown(singleUnitTotalNominal, plan);

                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedPlanId(plan.id)}
                      className={`p-3 rounded-2xl border text-right transition-all flex items-center justify-between ${
                        isSelected
                          ? 'bg-violet-500/15 border-violet-500 text-[color:var(--cs-white)] shadow-md'
                          : 'bg-[var(--cs-surface-raised)] border-white/5 text-gray-300 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isSelected ? 'border-violet-400 bg-violet-500' : 'border-gray-500'
                        }`}>
                          {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-black" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <strong className="text-xs text-white">{plan.title}</strong>
                            {plan.badgeText && (
                              <span className="text-[9px] bg-violet-500/20 text-violet-600 dark:text-violet-400 px-1.5 py-0.2 rounded font-bold">
                                {plan.badgeText}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-gray-400 block mt-0.5">
                            پیش‌پرداخت امروز: <strong className="text-violet-600 dark:text-violet-400 font-mono">{formatToman(planBreakdown.advancePayableTodayToman)}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="text-left font-mono text-[11px]">
                        {plan.installmentCount === 1 ? (
                          <span className="text-emerald-400 font-bold">تسویه ۱۰۰٪</span>
                        ) : (
                          <span className="text-gray-400">{plan.installmentCount} مرحله</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Installment Stages Breakdown Table */}
              {breakdown.stages.length > 1 && (
                <div className="bg-[var(--cs-surface-raised)] p-3 rounded-2xl border border-white/5 space-y-1.5 text-[11px]">
                  <span className="text-[10px] font-bold text-gray-400 block mb-1">
                    جدول سررسید و مراحل پرداخت طرح انتخابی:
                  </span>
                  {breakdown.stages.map((st) => (
                    <div key={st.stageNumber} className="flex items-center justify-between text-gray-300 py-0.5">
                      <span className="flex items-center gap-1.5">
                        <span className={`w-1.5 h-1.5 rounded-full ${st.isCurrentStage ? 'bg-violet-600' : 'bg-gray-600'}`} />
                        <span>{st.stageName} ({st.dueDateDescription})</span>
                      </span>
                      <span className="font-mono font-bold text-white">
                        {formatToman(st.amountToman * quantity)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quantity Selector & Summary */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-gray-400">
                <span>تعداد سفارش:</span>
                <div className="flex items-center gap-3 bg-[var(--cs-surface-raised)] p-1.5 rounded-xl border border-white/10">
                  <button
                    type="button"
                    onClick={() => setQuantity(prev => Math.max(1, prev - 1))}
                    className="w-7 h-7 rounded-lg bg-[var(--cs-surface-high)] hover:bg-[var(--cs-surface-high)] text-white flex items-center justify-center font-bold text-sm transition-colors"
                  >
                    -
                  </button>
                  <span className="font-bold text-white font-mono text-sm w-5 text-center">
                    {formatNumberFa(quantity)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(prev => prev + 1)}
                    className="w-7 h-7 rounded-lg bg-[var(--cs-surface-high)] hover:bg-[var(--cs-surface-high)] text-white flex items-center justify-center font-bold text-sm transition-colors"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Live Pricing Breakdown */}
              <div className="bg-[var(--cs-surface-deep)] p-4 rounded-2xl border border-white/5 space-y-2 text-xs">
                <div className="flex justify-between text-gray-400">
                  <span>قیمت کل بازی و افزودنی‌ها:</span>
                  <span className="font-mono text-gray-200">{formatToman(singleUnitTotalNominal * quantity)}</span>
                </div>
                {breakdown.interestAmountToman > 0 && (
                  <div className="flex justify-between text-gray-400">
                    <span>هزینهٔ پرداخت اقساطی:</span>
                    <span className="font-mono text-green-400">+{formatToman(breakdown.interestAmountToman * quantity)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-2 border-t border-white/10 text-white">
                  <span className="font-bold">مبلغ پیش‌پرداخت امروز:</span>
                  <div className="text-right">
                    <span className="text-xl sm:text-2xl font-black text-violet-600 dark:text-violet-400 font-mono block">
                      {formatToman(grandPayableToday)}
                    </span>
                    {breakdown.stages.length > 1 && (
                      <span className="text-[10px] text-gray-400 block font-mono">
                        (مجموع کل تعهد اقساط: {formatToman(grandTotalCost)})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Main Pre-order CTA */}
              <button
                id="submit-preorder-btn"
                type="button"
                onClick={handlePreorderClick}
                className="w-full bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-black font-black py-4 px-6 rounded-2xl shadow-xl shadow-amber-950/40 text-sm transition-transform active:scale-98 flex items-center justify-center gap-2"
              >
                <span>ثبت پیش‌ثبت‌نام و پرداخت {formatToman(grandPayableToday)}</span>
                <ArrowRight className="w-4 h-4 rotate-180" />
              </button>

              <div className="flex items-center justify-center gap-2 text-[11px] text-gray-400 pt-1">
                <BadgeCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>امکان واریز مستقیم کارت‌به‌کارت به حساب ناشر یا درگاه آنلاین</span>
              </div>

            </div>

          </div>

        </div>

      </div>

    </div>
  );
};
