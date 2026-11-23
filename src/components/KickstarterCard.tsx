'use client';

import { CatalogImage } from './CatalogImage';
import { CampaignQuotaCover } from './CampaignQuotaCover';
import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
import React from 'react';
import {
  Flame,
  Clock,
  ArrowLeft,
  Sparkles,
  CreditCard,
  Users,
  TrendingUp
} from 'lucide-react';
import { KickstarterCampaign } from '../types';
import { formatToman, calculateProgressPercentage, getDaysLeft, formatNumberFa, imageSrcSet } from '../lib/utils';

interface KickstarterCardProps {
  campaign: KickstarterCampaign;
  onSelect: (campaignId: string) => void;
}

/** Compact responsive campaign card */
export const KickstarterCard: React.FC<KickstarterCardProps> = ({ campaign, onSelect }) => {
  const progress = calculateProgressPercentage(campaign.preordersCount ?? 0, campaign.targetQuotaCount ?? 0);
  const daysLeft = getDaysLeft(campaign.endDate);
  const unlockedGoals = campaign.stretchGoals.filter(s => s.isUnlocked).length;
  // Live, backend-computed pre-order tally — never a stored demo counter.
  const preordersCount = campaign.preordersCount ?? 0;

  return (
    <StoreLink href={catalogPath('kickstarter', campaign)}
      id={`campaign-card-${campaign.id}`}
      onSelect={() => onSelect(campaign.id)}
      className="block group min-w-0 bg-[var(--cs-surface)] border border-purple-500/15 hover:border-purple-500/40 rounded-2xl sm:rounded-3xl overflow-hidden shadow-sm hover:shadow-xl hover:shadow-purple-950/10 transition-all duration-300 flex cursor-pointer hover:-translate-y-0.5"
    >
      {/* Thumbnail */}
      <div className="relative w-32 sm:w-48 shrink-0 aspect-[4/3] sm:aspect-[16/10] overflow-hidden bg-[var(--cs-surface-deep)]">
        <CatalogImage
          src={campaign.heroBanner}
          alt={campaign.titleFa}
          loading="lazy"
          decoding="async"
          width={1200}
          height={750}
          srcSet={imageSrcSet(campaign.heroBanner, [320, 480, 800, 1200])}
          sizes="(min-width: 640px) 192px, 128px"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
        {campaign.quotaReached ? <CampaignQuotaCover /> : <span className="absolute top-2 right-2 bg-gradient-to-r from-violet-600 to-purple-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1 shadow-md">
          <Flame className="w-3 h-3" />
          پیش‌خرید
        </span>}
        {campaign.installmentSupported && (
          <span className="absolute bottom-2 right-2 bg-black/60 backdrop-blur-md text-purple-300 text-[10px] font-bold px-1.5 py-0.5 rounded-md border border-purple-400/30">
            اقساطی
          </span>
        )}
      </div>

      {/* Body */}
      <div className="min-w-0 flex-1 p-3 sm:p-4 flex flex-col justify-between gap-2">

        <div className="min-w-0">
          <div className="text-[10px] text-purple-600 dark:text-purple-400 font-bold flex items-center gap-1 mb-0.5">
            <Sparkles className="w-3 h-3 shrink-0" />
            <span className="truncate">{campaign.vendor?.nameFa || 'تولیدکننده بردگیم'}</span>
          </div>
          <h3 className="text-sm sm:text-base font-black text-[var(--cs-text)] line-clamp-1 group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors">
            {campaign.titleFa}
          </h3>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1">
          <div className="w-full bg-purple-500/10 dark:bg-white/10 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-500 h-full rounded-full"
              style={{ width: `${Math.min(progress, 100)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-medium text-[var(--cs-text-muted)] gap-2">
            <span className="text-purple-600 dark:text-purple-400 font-bold shrink-0">{campaign.targetQuotaCount > 0 ? `${formatNumberFa(progress)}٪ از حد نصاب` : 'حد نصاب اعلام نشده'}</span>
            <span className="font-bold text-[var(--cs-text)] tabular-nums">{formatNumberFa(preordersCount)} نسخه پیش‌ثبت‌نام</span>
          </div>
        </div>

        {/* Metrics + CTA */}
        <div className="flex items-center justify-between gap-2 text-[11px] pt-1.5 border-t border-[var(--cs-border-subtle)]">
          <div className="flex items-center gap-2.5 sm:gap-3 text-[var(--cs-text-muted)] min-w-0">
            <span className="shrink-0">شروع از <strong className="text-purple-700 dark:text-purple-300 font-black">{formatToman(campaign.basePriceToman)}</strong></span>
            <span className="hidden sm:flex items-center gap-1 shrink-0">
              <Clock className="w-3 h-3" />
              {formatNumberFa(daysLeft)} روز
            </span>
            {unlockedGoals > 0 && (
              <span className="hidden md:flex items-center gap-1 text-emerald-600 dark:text-emerald-400 shrink-0">
                <TrendingUp className="w-3 h-3" />
                {formatNumberFa(unlockedGoals)} گل
              </span>
            )}
            <span className="hidden lg:flex items-center gap-1 shrink-0 text-purple-600 dark:text-purple-400">
              <CreditCard className="w-3 h-3" />
              ۲ تا ۴ قسط
            </span>
          </div>
          <span className="text-xs font-bold text-purple-600 dark:text-purple-400 flex items-center gap-1 shrink-0 group-hover:-translate-x-1 transition-transform">
            <span className="hidden sm:inline">مشاهده و پیش‌خرید</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </span>
        </div>

      </div>
    </StoreLink>
  );
};
