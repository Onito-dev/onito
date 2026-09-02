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
import { formatToman, calculateProgressPercentage, getDaysLeft, formatNumberFa } from '../lib/utils';

interface KickstarterCardProps {
  campaign: KickstarterCampaign;
  onSelect: (campaignId: string) => void;
}

/** Compact horizontal campaign card — one per row. */
export const KickstarterCard: React.FC<KickstarterCardProps> = ({ campaign, onSelect }) => {
  const progress = calculateProgressPercentage(campaign.raisedToman, campaign.goalToman);
  const daysLeft = getDaysLeft(campaign.endDate);
  const unlockedGoals = campaign.stretchGoals.filter(s => s.isUnlocked).length;

  return (
    <div
      id={`campaign-card-${campaign.id}`}
      onClick={() => onSelect(campaign.id)}
      className="group min-w-0 bg-gradient-to-br from-amber-500/[0.05] to-[var(--cs-surface-raised)] hover:from-amber-500/[0.08] border border-amber-500/10 hover:border-amber-500/30 rounded-2xl overflow-hidden shadow-md hover:shadow-amber-950/20 transition-all duration-300 flex cursor-pointer hover:-translate-y-0.5"
    >

      {/* Thumbnail */}
      <div className="relative w-32 sm:w-44 shrink-0 aspect-[4/3] sm:aspect-[16/10] overflow-hidden bg-[var(--cs-canvas)]">
        <img
          src={campaign.heroBanner}
          alt={campaign.titleFa}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />
        <span className="absolute top-1.5 right-1.5 bg-amber-500 text-black text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1 shadow-md">
          <Flame className="w-3 h-3" />
          پیش‌خرید
        </span>
        {campaign.installmentSupported && (
          <span className="absolute bottom-1.5 right-1.5 bg-[var(--cs-surface)]/90 backdrop-blur-sm text-amber-400 text-[10px] font-bold px-1.5 py-0.5 rounded-md border border-amber-500/30">
            اقساطی
          </span>
        )}
      </div>

      {/* Body */}
      <div className="min-w-0 flex-1 p-3 sm:p-4 flex flex-col justify-between gap-2">

        <div className="min-w-0">
          <div className="text-[10px] text-amber-400 font-bold flex items-center gap-1.5 mb-0.5">
            <Sparkles className="w-3 h-3 shrink-0" />
            <span className="truncate">{campaign.vendor?.nameFa || 'تولیدکننده بردگیم'}</span>
          </div>
          <h3 className="text-sm sm:text-base font-black text-white line-clamp-1 group-hover:text-amber-400 transition-colors">
            {campaign.titleFa}
          </h3>
        </div>

        {/* Progress */}
        <div className="space-y-1">
          <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-gradient-to-r from-amber-500 to-amber-400 h-full rounded-full"
              style={{ width: `${Math.min(progress, 100)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-medium text-gray-400 gap-2">
            <span className="text-amber-400 font-bold shrink-0">{formatNumberFa(progress)}٪ از حدنصاب</span>
            <span className="font-bold text-white tabular-nums">{formatNumberFa(campaign.backersCount)} پیش‌خرید</span>
          </div>
        </div>

        {/* Inline metrics + CTA */}
        <div className="flex items-center justify-between gap-2 text-[11px] pt-1.5 border-t border-white/5">
          <div className="flex items-center gap-3 text-gray-400 min-w-0">
            <span className="shrink-0">شروع از <strong className="text-amber-400 font-bold">{formatToman(campaign.basePriceToman)}</strong></span>
            <span className="flex items-center gap-1 shrink-0">
              <Users className="w-3 h-3" />
              {formatNumberFa(campaign.backersCount)} پیش‌خرید
            </span>
            <span className="flex items-center gap-1 shrink-0">
              <Clock className="w-3 h-3" />
              {formatNumberFa(daysLeft)} روز
            </span>
            {unlockedGoals > 0 && (
              <span className="hidden xs:inline sm:inline flex items-center gap-1 text-emerald-400 shrink-0">
                <TrendingUp className="w-3 h-3" />
                {formatNumberFa(unlockedGoals)} استرچ‌گل
              </span>
            )}
            <span className="hidden md:flex items-center gap-1 shrink-0 text-amber-400">
              <CreditCard className="w-3 h-3" />
              ۲ تا ۴ قسطه
            </span>
          </div>
          <span className="text-xs font-bold text-amber-400 flex items-center gap-1 shrink-0 group-hover:-translate-x-1 transition-transform">
            <span className="hidden sm:inline">مشاهده و پیش‌خرید</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </span>
        </div>

      </div>
    </div>
  );
};
