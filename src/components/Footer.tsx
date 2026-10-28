'use client';

import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
import React, { useMemo } from 'react';
import {
  Dices,
  Flame,
  CreditCard,
  CalendarDays,
  Truck,
  Sparkles,
  ArrowLeft,
  ArrowUp,
  ShoppingBag,
  Building2,
  ClipboardList,
  User as UserIcon,
  ShieldCheck,
  Heart,
  Trophy
} from 'lucide-react';
import { KickstarterCampaign } from '../types';
import {
  formatNumberFa,
  formatToman,
  calculateProgressPercentage,
  getDaysLeft
} from '../lib/utils';

type StorefrontTab =
  | 'home'
  | 'kickstarter'
  | 'games'
  | 'shop'
  | 'vendors'
  | 'orders'
  | 'admin'
  | 'profile';

interface FooterProps {
  onNavigate: (tab: StorefrontTab) => void;
  onSelectCampaign: (id: string) => void;
  /** Live catalog — the footer never hardcodes campaigns or counts. */
  campaigns: KickstarterCampaign[];
  gamesCount: number;
  vendorsCount: number;
  isAuthenticated: boolean;
}

/**
 * Small pill used for the service promises row.
 */
const Promise_ = ({ icon, label }: { icon: React.ReactNode; label: string }) => (
  <span className="flex items-center gap-1.5 font-bold text-[var(--cs-text-secondary)] bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-full px-3 py-1.5 shadow-[var(--shadow-sm)] whitespace-nowrap">
    <span className="text-[var(--cap-600)] dark:text-[var(--cap-300)] flex items-center">{icon}</span>
    {label}
  </span>
);

/**
 * Footer link. `min-h-9` (36px) keeps dense link lists comfortable on touch
 * while staying well above the 24px WCAG 2.5.8 minimum for inline text links.
 */
const FLink: React.FC<{ href: string; onClick?: () => void; children: React.ReactNode }> = ({ href, onClick, children }) => (
  <StoreLink
    href={href}
    onSelect={onClick}
    className="group text-start inline-flex items-center gap-1.5 min-h-9 text-[var(--cs-text-muted)] hover:text-[var(--cap-600)] dark:hover:text-[var(--cap-300)] transition-colors"
  >
    <ArrowLeft className="w-3 h-3 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all shrink-0" />
    {children}
  </StoreLink>
);

const StatBox = ({ value, label, hint }: { value: string; label: string; hint?: string }) => (
  <div className="rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] px-3 py-2.5 text-center shadow-[var(--shadow-sm)]">
    <div className="text-sm font-black text-[var(--cap-600)] dark:text-[var(--cap-300)]">{value}</div>
    <div className="text-[var(--cs-text-muted)] mt-0.5">{label}</div>
    {hint ? <div className="text-[var(--cs-text-muted)] opacity-80 mt-0.5">{hint}</div> : null}
  </div>
);

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  onSelectCampaign,
  campaigns,
  gamesCount,
  vendorsCount,
  isAuthenticated
}) => {
  /**
   * Live campaigns for the "in progress" column: active crowdfunds first (the
   * ones a visitor can actually join), then whatever else the catalog has.
   * The previous footer hardcoded two campaign ids that could disappear from
   * the catalog while the links stayed behind.
   */
  const liveCampaigns = useMemo(() => {
    const active = campaigns.filter((c) => c.status === 'active');
    const pool = active.length > 0 ? active : campaigns;
    return [...pool].sort((a, b) => b.raisedToman - a.raisedToman).slice(0, 3);
  }, [campaigns]);

  const activeCount = useMemo(
    () => campaigns.filter((c) => c.status === 'active').length,
    [campaigns]
  );

  // Nothing has loaded yet (the catalog is fetched client-side): show a dash
  // instead of a wall of zeros that reads like "this store is empty".
  const hasCatalog = campaigns.length > 0 || gamesCount > 0 || vendorsCount > 0;
  const stat = (value: number) => (hasCatalog ? formatNumberFa(value) : '—');

  // Crowdfunding totals across the live catalog (displayed in million toman).
  const crowdfunding = useMemo(() => {
    const funded = campaigns.reduce((sum, c) => sum + (c.raisedToman || 0), 0);
    const backers = campaigns.reduce((sum, c) => sum + (c.backersCount || 0), 0);
    return {
      fundedMillion: formatNumberFa(Math.round(funded / 1_000_000)),
      backers: formatNumberFa(backers)
    };
  }, [campaigns]);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="mt-12 sm:mt-16 border-t border-[var(--cs-border-subtle)] bg-[var(--cs-surface-deep)] text-[var(--cs-text-muted)] text-xs">

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14">

        {/* ── Call to action band ───────────────────────────────────────── */}
        <section className="relative overflow-hidden rounded-3xl border border-white/10 shadow-[var(--shadow-lg)]">
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-bl from-[var(--cap-800)] via-[var(--cap-700)] to-[var(--cap-500)]"
          />
          <div
            aria-hidden
            className="absolute -top-24 left-1/4 h-56 w-56 rounded-full bg-white/20 blur-3xl opacity-70"
          />
          <div
            aria-hidden
            className="absolute inset-0 text-white opacity-[0.12] [background-image:radial-gradient(currentColor_1px,transparent_1px)] [background-size:14px_14px]"
          />

          <div className="relative z-10 p-5 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-center gap-6 lg:gap-10">
            <div className="flex-1 min-w-0 space-y-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 font-black text-white backdrop-blur-sm">
                <Sparkles className="w-3.5 h-3.5" />
                پیش‌خرید جمعی بردگیم ایرانی
              </span>
              <h3 className="on-media text-lg sm:text-2xl font-black tracking-tight">
                کمپین بعدی را از دست نده؛ با پرداخت اقساطی جایگاهت را رزرو کن
              </h3>
              <p className="on-media-sub text-xs sm:text-sm leading-relaxed max-w-2xl">
                تیم اونیتو با ناشران ایرانی همکاری می‌کند تا بازی‌های رومیزی پیش از چاپ
                به دست حامیان برسد — بدون واسطه و با شرایط پرداخت منعطف.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0 w-full sm:w-auto">
              <StoreLink href={navPath('kickstarter')}
                onSelect={() => onNavigate('kickstarter')}
                className="inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-2xl bg-white text-[var(--cap-700)] font-black hover:bg-white/90 transition-colors shadow-md"
              >
                <Flame className="w-4 h-4" />
                کمپین‌های فعال
              </StoreLink>
              <StoreLink href={navPath('profile')}
                onSelect={() => onNavigate('profile')}
                className="inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-2xl border border-white/30 bg-white/10 text-white font-bold backdrop-blur-sm hover:bg-white/20 transition-colors"
              >
                <UserIcon className="w-4 h-4" />
                {isAuthenticated ? 'پنل کاربری من' : 'ورود / ثبت‌نام'}
              </StoreLink>
            </div>
          </div>

          {/* Live catalog stats — real counts, no vanity numbers. */}
          <div className="relative z-10 border-t border-white/15 grid grid-cols-3 divide-x divide-white/15">
            {[
              { icon: <Dices className="w-4 h-4" />, value: stat(gamesCount), label: 'بازی در فروشگاه' },
              { icon: <Trophy className="w-4 h-4" />, value: stat(activeCount), label: 'کمپین در جریان' },
              { icon: <Building2 className="w-4 h-4" />, value: stat(vendorsCount), label: 'ناشر همکار' }
            ].map((item) => (
              <div key={item.label} className="px-3 py-3 sm:py-4 flex items-center justify-center gap-2.5">
                <span className="text-white/80 shrink-0">{item.icon}</span>
                <span className="min-w-0">
                  <strong className="on-media block text-base sm:text-lg font-black leading-none">
                    {item.value}
                  </strong>
                  <span className="on-media-sub block mt-1 truncate">{item.label}</span>
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* ── Service promises ──────────────────────────────────────────── */}
        <div className="flex items-center justify-center gap-x-2.5 gap-y-2 flex-wrap pt-6 pb-2">
          <Promise_ icon={<Flame className="w-3.5 h-3.5" />} label="پیش‌خرید اقساطی" />
          <Promise_ icon={<CreditCard className="w-3.5 h-3.5" />} label="کارت‌به‌کارت مستقیم" />
          <Promise_ icon={<CalendarDays className="w-3.5 h-3.5" />} label="اقساط مرحله‌ای" />
          <Promise_ icon={<Truck className="w-3.5 h-3.5" />} label="ارسال به سراسر ایران" />
        </div>

        {/* ── Main link grid ────────────────────────────────────────────── */}
        <div className="pt-8 pb-10 sm:pb-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 sm:gap-10">

          {/* Brand */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[var(--cap-700)] via-[var(--cap-600)] to-[var(--cap-400)] flex items-center justify-center shadow-md shadow-[var(--cap-500)]/25">
                <Dices className="w-5 h-5 text-white stroke-[2.5]" />
              </div>
              <div className="text-lg font-black tracking-tight flex items-baseline gap-1">
                <span className="text-[var(--cap-600)] dark:text-[var(--cap-300)]">ONITO</span>
                <span className="text-[var(--cs-text)]">STORE</span>
              </div>
            </div>
            <p className="leading-relaxed">
              فروشگاه و پلتفرم پیش‌خرید جمعی بازی‌های رومیزی در ایران؛ با پرداخت
              کارت‌به‌کارت، اقساط مرحله‌ای و همکاری مستقیم با ناشران داخلی.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <StatBox
                value={hasCatalog ? crowdfunding.fundedMillion : '—'}
                label="تأمین مالی جمعی"
                hint="میلیون تومان"
              />
              <StatBox
                value={hasCatalog ? crowdfunding.backers : '—'}
                label="تعداد حامیان"
                hint="در کمپین‌ها"
              />
            </div>
          </div>

          {/* Sections */}
          <nav className="space-y-3" aria-labelledby="footer-sections">
            <h3 id="footer-sections" className="text-[var(--cs-text)] font-bold flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[var(--cap-600)] dark:text-[var(--cap-300)]" />
              بخش‌های سایت
            </h3>
            <ul className="space-y-1.5">
              <li><FLink href={navPath('kickstarter')} onClick={() => onNavigate('kickstarter')}>کمپین‌های پیش‌خرید</FLink></li>
              <li><FLink href={navPath('shop')} onClick={() => onNavigate('shop')}>فروشگاه بازی‌های موجود</FLink></li>
              <li><FLink href={navPath('vendors')} onClick={() => onNavigate('vendors')}>ناشران و تولیدکنندگان</FLink></li>
              <li><FLink href="/categories">دسته‌بندی بازی‌ها</FLink></li>
              <li><FLink href="/blog">مجله و راهنمای خرید</FLink></li>
              <li><FLink href="/pages">اطلاعات و راهنمای فروشگاه</FLink></li>
            </ul>
          </nav>

          {/* Live campaigns */}
          <nav className="space-y-3 min-w-0" aria-labelledby="footer-campaigns">
            <h3 id="footer-campaigns" className="text-[var(--cs-text)] font-bold flex items-center gap-2">
              <Flame className="w-4 h-4 text-[var(--cap-600)] dark:text-[var(--cap-300)]" />
              کمپین‌های در جریان
            </h3>

            {liveCampaigns.length > 0 ? (
              <ul className="space-y-3">
                {liveCampaigns.map((campaign) => {
                  const percent = calculateProgressPercentage(campaign.raisedToman, campaign.goalToman);
                  const daysLeft = campaign.daysRemaining ?? getDaysLeft(campaign.endDate);
                  return (
                    <li key={campaign.id}>
                      <StoreLink href={catalogPath('kickstarter', campaign)}
                        onSelect={() => onSelectCampaign(campaign.id)}
                        className="group w-full text-start rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-3 hover:border-[var(--cap-500)]/50 hover:shadow-[var(--shadow-md)] transition-all"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <strong className="line-clamp-2 text-[var(--cs-text)] group-hover:text-[var(--cap-600)] dark:group-hover:text-[var(--cap-300)] transition-colors font-bold">
                            {campaign.titleFa}
                          </strong>
                          <span className="shrink-0 rounded-full border border-[var(--cs-border-medium)] bg-[var(--cs-surface-raised)] px-2 py-0.5 font-black text-[var(--cap-600)] dark:text-[var(--cap-300)]">
                            {formatNumberFa(percent)}٪
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--cs-surface-high)]">
                          <div
                            className="h-full rounded-full bg-gradient-to-l from-[var(--cap-600)] to-[var(--cap-400)]"
                            style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
                          />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <span>{formatToman(campaign.raisedToman)}</span>
                          <span className={daysLeft > 0 ? 'text-[var(--cap-600)] dark:text-[var(--cap-300)] font-bold' : ''}>
                            {daysLeft > 0 ? `${formatNumberFa(daysLeft)} روز مانده` : 'مهلت پایانیافته'}
                          </span>
                        </div>
                      </StoreLink>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-3 leading-relaxed">
                به‌زودی کمپین تازه‌ای برای پیش‌خرید اعلام می‌شود.
              </p>
            )}
          </nav>

          {/* Account & services */}
          <nav className="space-y-3" aria-labelledby="footer-account">
            <h3 id="footer-account" className="text-[var(--cs-text)] font-bold flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-[var(--cap-600)] dark:text-[var(--cap-300)]" />
              حساب و سفارش‌ها
            </h3>
            <ul className="space-y-1.5">
              <li>
                <FLink href={navPath('profile')} onClick={() => onNavigate('profile')}>
                  {isAuthenticated ? 'پنل کاربری من' : 'ورود و ثبت‌نام'}
                </FLink>
              </li>
              <li><FLink href={navPath('orders')} onClick={() => onNavigate('orders')}>پیگیری سفارش‌ها</FLink></li>
              <li><FLink href={navPath('orders')} onClick={() => onNavigate('orders')}>آپلود فیش بانکی و اقساط</FLink></li>
            </ul>

            <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-3">
              <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--cap-600)] dark:text-[var(--cap-300)]" />
              <p className="leading-relaxed">
                پرداخت کارت‌به‌کارت مستقیم به حساب ناشر؛ رسید بانکی هر قسط توسط کارشناس
                مالی بررسی و تأیید می‌شود.
              </p>
            </div>

          </nav>

        </div>
      </div>

      {/* ── Bottom bar ──────────────────────────────────────────────────── */}
      <div className="border-t border-[var(--cs-border-subtle)] bg-[var(--cs-surface)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-center">
            <span>تمامی حقوق برای پلتفرم اونیتو محفوظ است • ساخته‌شده با</span>
            <Heart className="w-3.5 h-3.5 shrink-0 fill-[var(--cap-600)] text-[var(--cap-600)] dark:fill-[var(--cap-300)] dark:text-[var(--cap-300)]" />
            <span>برای جامعه بردگیم ایران</span>
          </p>

          <div className="flex items-center gap-2">
            <StoreLink href={navPath('orders')}
              onSelect={() => onNavigate('orders')}
              className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] font-bold text-[var(--cs-text-secondary)] hover:border-[var(--cap-500)]/50 transition-colors"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              پیگیری سفارش
            </StoreLink>
            <button
              onClick={scrollToTop}
              aria-label="بازگشت به بالای صفحه"
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] hover:border-[var(--cap-500)]/50 hover:text-[var(--cap-600)] dark:hover:text-[var(--cap-300)] transition-colors"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

    </footer>
  );
};
