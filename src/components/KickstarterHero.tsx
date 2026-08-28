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
import { formatToman, calculateProgressPercentage, getDaysLeft, formatNumberFa } from '../lib/utils';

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
  const progress = calculateProgressPercentage(campaign.raisedToman, campaign.goalToman);
  const daysLeft = getDaysLeft(campaign.endDate);
  const unlockedStretchGoalsCount = campaign.stretchGoals.filter(s => s.isUnlocked).length;

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-500/[0.06] via-[var(--cs-surface)] to-[var(--cs-surface)] border border-amber-500/15 shadow-2xl p-6 sm:p-8 lg:p-8 my-6">
      {/* Background Graphic Accents */}
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-amber-500/8 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-lime-600/8 rounded-full blur-3xl pointer-events-none" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative z-10">

        {/* Left Side: Campaign Media Preview */}
        <div className="lg:col-span-6 space-y-4">
          <div className="relative rounded-2xl overflow-hidden group shadow-2xl border border-white/10 aspect-[16/10]">
            <img
              src={campaign.heroBanner}
              alt={campaign.titleFa}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 opacity-90 group-hover:opacity-100"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[var(--cs-canvas)] via-[var(--cs-canvas)]/40 to-transparent" />

            {/* Top Badges */}
            <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex flex-wrap items-center gap-2 max-w-[calc(100%-1.5rem)]">
              <span className="bg-lime-500 text-black text-xs font-black px-3 py-1 rounded-full shadow-lg flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" />
                کمپین برگزیده کیک‌استارتر
              </span>
              <span className="bg-[var(--cs-surface)]/90 backdrop-blur-md text-gray-200 text-xs font-bold px-3 py-1 rounded-full border border-white/10">
                چاپ فاخر اختصاصی
              </span>
            </div>

            {/* Bottom Caption */}
            <div className="absolute bottom-4 right-4 left-4">
              <div className="flex items-center gap-2 mb-1">
                <span className="bg-lime-500/20 text-lime-400 text-[10px] font-bold px-2 py-0.5 rounded border border-lime-500/30 tracking-widest uppercase">
                  FEATURED CAMPAIGN
                </span>
                <span className="text-xs text-gray-400 font-medium">
                  تولیدکننده: {campaign.vendor?.nameFa || 'مستفیل گیمز'}
                </span>
              </div>
              <h3 className="text-lg sm:text-2xl font-black text-white line-clamp-1 drop-shadow-md">
                {campaign.titleFa}
              </h3>
            </div>
          </div>

          {/* Quick Prototype Thumbnails */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 min-w-0">
            {campaign.prototypeImages.slice(0, 3).map((img, idx) => (
              <div
                key={idx}
                className="rounded-xl overflow-hidden h-20 border border-white/5 shadow-md relative group cursor-pointer bg-[var(--cs-surface-raised)]"
                onClick={() => onViewCampaign(campaign.id)}
              >
                <img src={img} alt="Prototype" className="w-full h-full object-cover group-hover:scale-110 transition-transform opacity-75 group-hover:opacity-100" />
                <div className="absolute inset-0 bg-[var(--cs-canvas)]/30 group-hover:bg-transparent transition-colors" />
              </div>
            ))}
          </div>
        </div>

        {/* Right Side: Crowdfunding Metrics & CTAs */}
        <div className="lg:col-span-6 space-y-5">

          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className="bg-lime-500/10 text-lime-500 text-[10px] font-bold px-2.5 py-0.5 rounded border border-lime-500/20 tracking-widest uppercase">
                ONITO CROWDFUNDING
              </span>
              <span className="text-gray-500 text-xs italic">پروژه فعال جذب سرمایه جمعی</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white leading-tight tracking-tight">
              {campaign.titleFa}
            </h1>
            <p className="text-gray-300 text-xs sm:text-sm mt-2 leading-relaxed line-clamp-2 font-normal">
              {campaign.summaryFa}
            </p>
          </div>

          {/* Progress Bar & Amount Stats (Immersive Panel) */}
          <div className="p-5 bg-gradient-to-br from-amber-500/8 via-[var(--cs-surface-raised)] to-[var(--cs-surface)] border border-amber-500/15 rounded-2xl space-y-4">

            <div className="flex items-end justify-between">
              <div>
                <div className="text-2xl sm:text-3xl font-black text-white">
                  {formatToman(campaign.raisedToman)}
                </div>
                <div className="text-xs text-lime-500 font-bold mt-0.5">
                  {formatNumberFa(progress)}٪ جذب سرمایه شده (هدف: {formatToman(campaign.goalToman)})
                </div>
              </div>
              <div className="text-left">
                <div className="text-sm font-bold text-white">{formatNumberFa(daysLeft)} روز</div>
                <div className="text-xs text-gray-500">زمان باقیمانده</div>
              </div>
            </div>

            {/* Glowing Amber Progress Bar */}
            <div className="space-y-1.5">
              <div className="w-full bg-white/10 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-amber-500 to-amber-400 h-full rounded-full transition-all duration-1000 shadow-[0_0_12px_rgba(245,158,11,0.45)]"
                  style={{ width: `${Math.min(progress, 100)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-bold text-gray-400">
                <span className="text-amber-400 font-black">{unlockedStretchGoalsCount} از {campaign.stretchGoals.length} استرچ‌گل باز شده</span>
                <span className="text-gray-400">حامیان: {formatNumberFa(campaign.backersCount)} نفر</span>
              </div>
            </div>

            {/* Key 3 Metrics Row */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-2 border-t border-white/5 text-center min-w-0">
              <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-white/5">
                <div className="text-xs text-gray-500 mb-1">خریداران پروژه</div>
                <div className="text-base sm:text-lg font-bold text-white">
                  {formatNumberFa(campaign.backersCount)} <span className="text-xs font-normal text-gray-500">نفر</span>
                </div>
              </div>

              <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-white/5">
                <div className="text-xs text-gray-500 mb-1">زمان باقیمانده</div>
                <div className="text-base sm:text-lg font-bold text-white">
                  {formatNumberFa(daysLeft)} <span className="text-xs font-normal text-gray-500">روز</span>
                </div>
              </div>

              <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-white/5">
                <div className="text-xs text-gray-500 mb-1">وضعیت پروژه</div>
                <div className="text-xs font-bold text-emerald-400 mt-1">
                  تولید و توسعه
                </div>
              </div>
            </div>

          </div>

          {/* Payment & Installment Perks */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-gray-300">
            <div className="flex items-center gap-2 bg-[var(--cs-surface-raised)] p-2.5 rounded-xl border border-white/5">
              <div className="w-7 h-7 rounded-lg bg-lime-500/10 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4 text-lime-400" />
              </div>
              <div>
                <div className="font-bold text-white text-xs">پرداخت اقساطی ۲ تا ۴ مرحله‌ای</div>
                <div className="text-[10px] text-gray-400">امکان تسویه مرحله‌ای مطابق پیشرفت کار</div>
              </div>
            </div>
            <div className="flex items-center gap-2 bg-[var(--cs-surface-raised)] p-2.5 rounded-xl border border-white/5">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <div className="font-bold text-white text-xs">کارت به کارت مستقیم به ناشر</div>
                <div className="text-[10px] text-gray-400">واریز بدون واسطه به حساب سازنده</div>
              </div>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="flex flex-col sm:flex-row items-stretch gap-3 pt-1">
            <button
              id="hero-view-campaign-btn"
              onClick={() => onViewCampaign(campaign.id)}
              className="flex-1 bg-lime-500 hover:bg-lime-400 text-black font-black py-3 px-6 rounded-xl shadow-lg shadow-lime-500/20 transition-colors flex items-center justify-center gap-2 group text-sm"
            >
              <span>مشاهده پکیج‌ها و پیش‌خرید</span>
              <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            </button>

            <button
              id="hero-pledge-quick-btn"
              onClick={() => onQuickPledge(campaign)}
              className="bg-[var(--cs-surface-raised)] hover:bg-white/10 text-white text-sm font-bold py-3 px-5 rounded-xl border border-white/10 transition-colors flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 text-lime-400" />
              <span>پیش‌خرید سریع</span>
            </button>
          </div>

        </div>

      </div>
    </section>
  );
};
