'use client';

import { CatalogImage } from './CatalogImage';
import { CampaignQuotaCover } from './CampaignQuotaCover';
import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
import React from 'react';
import {
  Flame,
  Clock,
  Users,
  TrendingUp,
  ShieldCheck,
  CreditCard,
  Sparkles,
  ArrowLeft,
  ChevronLeft
} from 'lucide-react';
import { KickstarterCampaign } from '../types';
import { formatToman, calculateProgressPercentage, getDaysLeft, formatNumberFa, imageSrcSet } from '../lib/utils';

interface KickstarterHeroProps {
  campaign: KickstarterCampaign;
  onViewCampaign: (campaignId: string) => void;
  onQuickPledge: (campaign: KickstarterCampaign) => void;
}

export const KickstarterHero: React.FC<KickstarterHeroProps> = ({
  campaign,
  onViewCampaign,
  onQuickPledge
}) => {
  const progress = calculateProgressPercentage(campaign.preordersCount ?? 0, campaign.targetQuotaCount ?? 0);
  const daysLeft = getDaysLeft(campaign.endDate);
  const unlockedStretchGoalsCount = campaign.stretchGoals.filter(s => s.isUnlocked).length;
  // Live, backend-computed pre-order tally (units) and the customers behind it.
  const preordersCount = campaign.preordersCount ?? 0;
  const quotaTarget = campaign.targetQuotaCount ?? 0;

  return (
    <section className="relative overflow-hidden rounded-3xl bg-[var(--cs-surface)] border border-purple-500/15 shadow-xl shadow-purple-950/5 p-4 sm:p-6 lg:p-8 my-4 sm:my-6 transition-all duration-300">
      {/* Background Graphic Accents */}
      <div className="absolute -top-24 -left-24 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-80 h-80 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center relative z-10">

        {/* Left Side: Campaign Media Preview */}
        <div className="lg:col-span-6 space-y-3 sm:space-y-4">
          <div className="relative rounded-2xl overflow-hidden group shadow-lg border border-[var(--cs-border-subtle)] aspect-[16/10]">
            <CatalogImage
              src={campaign.heroBanner}
              alt={campaign.titleFa}
              width={1200}
              height={750}
              fetchPriority="high"
              srcSet={imageSrcSet(campaign.heroBanner, [480, 800, 1200])}
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[var(--cs-hero-from)] via-[var(--cs-hero-via)] to-transparent" />

            {/* Top Badges */}
            {campaign.quotaReached ? <CampaignQuotaCover /> : <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex flex-wrap items-center gap-2 max-w-[calc(100%-1.5rem)]">
              <span className="bg-gradient-to-r from-violet-600 to-purple-600 text-white text-[11px] sm:text-xs font-black px-3 py-1 rounded-full shadow-md flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" />
                پیش‌خرید ویژه
              </span>
            </div>}

            {/* Bottom Caption on Media */}
            <div className="absolute bottom-3 right-3 left-3 sm:bottom-4 sm:right-4 sm:left-4">
              <span className="text-xs on-media-sub font-medium">
                {campaign.vendor?.nameFa || 'تولیدکننده'}
              </span>
            </div>
          </div>

          {/* Quick Prototype Thumbnails */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 min-w-0">
            {campaign.prototypeImages.slice(0, 3).map((img, idx) => (
              <StoreLink href={catalogPath('kickstarter', campaign)}
                key={idx}
                className="block rounded-xl overflow-hidden h-16 sm:h-20 border border-[var(--cs-border-subtle)] shadow-sm relative group cursor-pointer bg-[var(--cs-surface-raised)]"
                onSelect={() => onViewCampaign(campaign.id)}
              >
                <CatalogImage
                  src={img}
                  alt={`${campaign.titleFa} — نمونه اولیه ${idx + 1}`}
                  loading="lazy"
                  decoding="async"
                  width={200}
                  height={80}
                  srcSet={imageSrcSet(img, [200, 400])}
                  sizes="33vw"
                  className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                />
              </StoreLink>
            ))}
          </div>
        </div>

        {/* Right Side: Crowdfunding Metrics & CTAs */}
        <div className="lg:col-span-6 space-y-4 sm:space-y-5">

          <div>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-[var(--cs-text)] leading-tight tracking-tight">
              {campaign.titleFa}
            </h2>
            <p className="text-[var(--cs-text-secondary)] text-xs sm:text-sm mt-2 leading-relaxed line-clamp-2 font-normal">
              {campaign.summaryFa}
            </p>
          </div>

          {/* Progress Bar & Amount Stats */}
          <div className="p-4 sm:p-5 bg-[var(--cs-surface-deep)] border border-purple-500/15 rounded-2xl space-y-3.5">
            <div className="flex items-end justify-between">
              <div>
                <div className="text-xl sm:text-2xl font-black text-[var(--cs-text)] tabular-nums">
                  {formatNumberFa(preordersCount)} <span className="text-sm font-bold text-[var(--cs-text-muted)]">نسخه پیش‌ثبت‌نام شده</span>
                </div>
                <div className="text-xs text-purple-600 dark:text-purple-400 font-bold mt-0.5">
                  {campaign.targetQuotaCount > 0 ? `${formatNumberFa(progress)}٪ از حد نصاب تولید` : 'حد نصاب هنوز اعلام نشده'}
                  <span className="text-[var(--cs-text-muted)] font-medium mr-2">· شروع از {formatToman(campaign.basePriceToman)}</span>
                </div>
              </div>
              <div className="text-left">
                <div className="text-sm font-bold text-[var(--cs-text)]">{formatNumberFa(daysLeft)} روز</div>
                <div className="text-xs text-[var(--cs-text-muted)]">زمان باقیمانده</div>
              </div>
            </div>

            {/* Glowing Purple Progress Bar */}
            <div className="space-y-1.5">
              <div className="w-full bg-purple-500/10 dark:bg-white/10 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-500 h-full rounded-full transition-all duration-1000 shadow-[0_0_12px_rgba(168,85,247,0.45)]"
                  style={{ width: `${Math.min(progress, 100)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--cs-text-muted)]">
                <span className="text-purple-600 dark:text-purple-400 font-black">{unlockedStretchGoalsCount} از {campaign.stretchGoals.length} استرچ‌گل باز شده</span>
                {/* The production quota is only announced when the publisher set
                    one; `backersCount` is the live distinct-customer count. */}
                <span>
                  {quotaTarget > 0
                    ? `حدنصاب: ${formatNumberFa(quotaTarget)} نسخه · ${formatNumberFa(campaign.backersCount)} حامی`
                    : `${formatNumberFa(campaign.backersCount)} حامی`}
                </span>
              </div>
            </div>

            {/* Key 3 Metrics Row */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--cs-border-subtle)] text-center min-w-0">
              <div className="bg-[var(--cs-surface)] p-2.5 rounded-xl border border-[var(--cs-border-subtle)] shadow-xs">
                <div className="text-[11px] text-[var(--cs-text-muted)] mb-0.5">قیمت شروع</div>
                <div className="text-xs sm:text-sm font-bold text-[var(--cs-text)] tabular-nums">
                  {formatToman(campaign.basePriceToman)}
                </div>
              </div>

              <div className="bg-[var(--cs-surface)] p-2.5 rounded-xl border border-[var(--cs-border-subtle)] shadow-xs">
                <div className="text-[11px] text-[var(--cs-text-muted)] mb-0.5">زمان باقی</div>
                <div className="text-xs sm:text-sm font-bold text-[var(--cs-text)]">
                  {formatNumberFa(daysLeft)} روز
                </div>
              </div>

              <div className="bg-[var(--cs-surface)] p-2.5 rounded-xl border border-[var(--cs-border-subtle)] shadow-xs">
                <div className="text-[11px] text-[var(--cs-text-muted)] mb-0.5">وضعیت پروژه</div>
                <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  تولید و توسعه
                </div>
              </div>
            </div>
          </div>

          {/* Payment & Installment Perks */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="flex items-center gap-2.5 bg-[var(--cs-surface-deep)] p-2.5 rounded-xl border border-[var(--cs-border-subtle)]">
              <div className="w-8 h-8 rounded-lg bg-purple-500/10 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              </div>
              <div>
                <div className="font-bold text-[var(--cs-text)] text-xs">پرداخت اقساطی ۲ تا ۴ مرحله‌ای</div>
                <div className="text-[10px] text-[var(--cs-text-muted)]">تسویه مطابق پیشرفت تولید</div>
              </div>
            </div>
            <div className="flex items-center gap-2.5 bg-[var(--cs-surface-deep)] p-2.5 rounded-xl border border-[var(--cs-border-subtle)]">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <div className="font-bold text-[var(--cs-text)] text-xs">کارت به کارت مستقیم به ناشر</div>
                <div className="text-[10px] text-[var(--cs-text-muted)]">واریز امن بدون واسطه</div>
              </div>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="flex flex-col sm:flex-row items-stretch gap-2.5 pt-1">
            <StoreLink href={catalogPath('kickstarter', campaign)}
              id="hero-view-campaign-btn"
              onSelect={() => onViewCampaign(campaign.id)}
              className="flex-1 bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:from-violet-500 hover:to-purple-500 text-white font-black py-3 px-6 rounded-xl shadow-lg shadow-purple-600/25 transition-all flex items-center justify-center gap-2 group text-sm active:scale-[0.98]"
            >
              <span>مشاهده پکیج‌ها و پیش‌خرید</span>
              <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            </StoreLink>

            <button
              id="hero-pledge-quick-btn"
              onClick={() => onQuickPledge(campaign)}
              className="bg-[var(--cs-surface)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text)] text-sm font-bold py-3 px-5 rounded-xl border border-[var(--cs-border-medium)] transition-all flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>پیش‌خرید سریع</span>
            </button>
          </div>

        </div>

      </div>
    </section>
  );
};
