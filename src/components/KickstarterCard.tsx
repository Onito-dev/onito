import React from 'react';
import {
  Flame,
  Clock,
  Users,
  TrendingUp,
  ArrowLeft,
  ShieldAlert,
  Sparkles,
  CreditCard
} from 'lucide-react';
import { KickstarterCampaign } from '../types';
import { formatToman, calculateProgressPercentage, getDaysLeft, formatNumberFa } from '../lib/utils';

interface KickstarterCardProps {
  campaign: KickstarterCampaign;
  onSelect: (campaignId: string) => void;
}

export const KickstarterCard: React.FC<KickstarterCardProps> = ({ campaign, onSelect }) => {
  const progress = calculateProgressPercentage(campaign.raisedToman, campaign.goalToman);
  const daysLeft = getDaysLeft(campaign.endDate);
  const unlockedGoals = campaign.stretchGoals.filter(s => s.isUnlocked).length;

  return (
    <div
      id={`campaign-card-${campaign.id}`}
      onClick={() => onSelect(campaign.id)}
      className="group min-w-0 bg-gradient-to-br from-amber-500/[0.05] to-[var(--cs-surface-raised)] hover:from-amber-500/[0.08] border border-amber-500/10 hover:border-amber-500/30 rounded-2xl overflow-hidden shadow-xl hover:shadow-amber-950/20 transition-all duration-300 flex flex-col cursor-pointer"
    >
      {/* Top Banner Image */}
      <div className="relative aspect-[16/9] overflow-hidden bg-[var(--cs-canvas)]">
        <img
          src={campaign.heroBanner}
          alt={campaign.titleFa}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-90 group-hover:opacity-100"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--cs-surface-raised)] via-[var(--cs-canvas)]/30 to-transparent" />

        {/* Badges */}
        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          <span className="bg-amber-500 text-black text-[10px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1 shadow-md">
            <Flame className="w-3 h-3" />
            کیک‌استارتر فعال
          </span>
          {campaign.installmentSupported && (
            <span className="bg-[var(--cs-surface)]/90 text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-amber-500/30">
              اقساطی
            </span>
          )}
        </div>

        <div className="absolute bottom-2.5 right-3 left-3">
          <span className="text-xs text-lime-400 font-bold">
            {campaign.vendor?.nameFa || 'تولیدکننده بردگیم'}
          </span>
          <h3 className="text-base font-black text-white line-clamp-1 group-hover:text-lime-400 transition-colors">
            {campaign.titleFa}
          </h3>
        </div>
      </div>

      {/* Content Body */}
      <div className="p-4 flex-1 flex flex-col justify-between space-y-4">

        <p className="text-xs text-gray-400 line-clamp-2 leading-relaxed font-normal">
          {campaign.summaryFa}
        </p>

        {/* Progress Bar & Amount */}
        <div className="space-y-2 bg-[var(--cs-surface)] p-3 rounded-xl border border-white/5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-gray-400">جمع‌آوری شده:</span>
            <span className="font-bold text-white text-sm">{formatToman(campaign.raisedToman)}</span>
          </div>

          <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">              <div
              className="bg-gradient-to-r from-amber-500 to-amber-400 h-full rounded-full shadow-[0_0_10px_rgba(245,158,11,0.35)]"
              style={{ width: `${Math.min(progress, 100)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] font-medium text-gray-400">
            <span className="text-amber-400 font-bold">{formatNumberFa(progress)}٪ از هدف</span>
            <span>هدف: {formatToman(campaign.goalToman)}</span>
          </div>
        </div>

        {/* 3 Metric Pills */}
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="bg-[var(--cs-surface)] p-2 rounded-lg border border-white/5">
            <div className="text-xs text-gray-500 mb-0.5">خریداران</div>
            <div className="font-bold text-white">{formatNumberFa(campaign.backersCount)} نفر</div>
          </div>
          <div className="bg-[var(--cs-surface)] p-2 rounded-lg border border-white/5">
            <div className="text-xs text-gray-500 mb-0.5">باقیمانده</div>
            <div className="font-bold text-white">{formatNumberFa(daysLeft)} روز</div>
          </div>
          <div className="bg-[var(--cs-surface)] p-2 rounded-lg border border-white/5">
            <div className="text-xs text-gray-500 mb-0.5">اهداف ویژه</div>
            <div className="font-bold text-emerald-400">{unlockedGoals} باز شده</div>
          </div>
        </div>

        {/* Footer Button */}
        <div className="pt-2 border-t border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-1 text-[11px] text-gray-400">
            <CreditCard className="w-3.5 h-3.5 text-amber-400" />
            <span>خرید نقدی / ۲ تا ۴ قسطه</span>
          </div>
          <span className="text-xs font-bold text-amber-400 flex items-center gap-1 group-hover:-translate-x-1 transition-transform">
            <span>مشاهده و پیش‌خرید</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </span>
        </div>

      </div>
    </div>
  );
};
