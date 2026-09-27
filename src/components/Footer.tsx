'use client';

import React from 'react';
import {
  Dices,
  Flame,
  CreditCard,
  Calendar,
  Store,
  Music,
  BookOpen,
  ExternalLink,
  Heart
} from 'lucide-react';

interface FooterProps {
  onNavigate: (tab: any) => void;
  onSelectCampaign: (id: string) => void;
}

const ValueItem: React.FC<{ icon: React.ReactNode; title: string; sub: string }> = ({ icon, title, sub }) => (
  <div className="flex items-center gap-3.5 min-w-0">
    <div className="w-10 h-10 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
      {icon}
    </div>
    <div className="min-w-0">
      <strong className="text-[var(--cs-text)] text-sm block font-bold">{title}</strong>
      <span className="text-[11px] text-[var(--cs-text-muted)]">{sub}</span>
    </div>
  </div>
);

const FLink: React.FC<{ onClick?: () => void; children: React.ReactNode }> = ({ onClick, children }) => (
  // min-h-9 (36px) keeps dense footer link lists comfortable on touch while
  // staying well above the 24px WCAG 2.5.8 minimum for inline text links.
  <button onClick={onClick} className="text-start inline-flex items-center min-h-9 text-[var(--cs-text-muted)] hover:text-purple-600 dark:hover:text-purple-400 transition-colors">
    {children}
  </button>
);

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  onSelectCampaign
}) => {
  return (
    <footer className="bg-[var(--cs-surface-deep)] border-t border-[var(--cs-border-subtle)] text-[var(--cs-text-muted)] text-xs mt-12 sm:mt-16">

      {/* Top Value Badges — quiet pill chips, one row on mobile */}
      <div className="border-b border-[var(--cs-border-subtle)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-center gap-x-2.5 gap-y-2 flex-wrap text-[11px]">
          <span className="flex items-center gap-1.5 font-bold text-[var(--cs-text-secondary)] bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-full px-3 py-1.5 shadow-xs"><Flame className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />پیش‌خرید اقساطی</span>
          <span className="flex items-center gap-1.5 font-bold text-[var(--cs-text-secondary)] bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-full px-3 py-1.5 shadow-xs"><CreditCard className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />کارت‌به‌کارت مستقیم</span>
          <span className="flex items-center gap-1.5 font-bold text-[var(--cs-text-secondary)] bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-full px-3 py-1.5 shadow-xs"><Calendar className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />اقساط مرحله‌ای</span>
          <span className="flex items-center gap-1.5 font-bold text-[var(--cs-text-secondary)] bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-full px-3 py-1.5 shadow-xs"><Store className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />ارسال فوری</span>
        </div>
      </div>

      {/* Main Footer Links */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 grid grid-cols-1 md:grid-cols-4 gap-8 sm:gap-10">

        {/* Brand Col */}
        <div className="space-y-3.5 md:col-span-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-violet-600 via-purple-600 to-fuchsia-500 flex items-center justify-center shadow-md shadow-purple-500/20">
              <Dices className="w-5 h-5 text-white stroke-[2.5]" />
            </div>
            <div className="text-lg font-black tracking-tight flex items-center gap-1">
              <span className="text-purple-600 dark:text-purple-400">ONITO</span>
              <span className="text-[var(--cs-text)]">STORE</span>
            </div>
          </div>
          <p className="text-xs text-[var(--cs-text-muted)] leading-relaxed">
            پلتفرم پیش‌خرید و فروش تخصصی بازی‌های رومیزی در ایران.
          </p>
        </div>

        {/* Quick Navigation */}
        <div className="space-y-3">
          <strong className="text-[var(--cs-text)] text-xs block font-bold">بخش‌های اصلی پلتفرم</strong>
          <ul className="space-y-2 text-xs">
            <li><FLink onClick={() => onNavigate('kickstarter')}>کمپین‌های فعال پیش‌خرید</FLink></li>
            <li><FLink onClick={() => onNavigate('shop')}>فروشگاه بازی‌های موجود در انبار</FLink></li>
            <li><FLink onClick={() => onNavigate('vendors')}>فهرست ناشران و تولیدکنندگان ایرانی</FLink></li>
            <li><FLink onClick={() => onNavigate('profile')}>پنل کاربری و پیگیری اقساط</FLink></li>
          </ul>
        </div>

        {/* Special Projects */}
        <div className="space-y-3">
          <strong className="text-[var(--cs-text)] text-xs block font-bold">پروژه‌های ویژه</strong>
          <ul className="space-y-2 text-xs">
            <li>
              <FLink onClick={() => onSelectCampaign('cmp_blood_rage_reprint')}>
                بلاد ریج (Blood Rage Deluxe)
              </FLink>
            </li>
            <li>
              <FLink onClick={() => onSelectCampaign('cmp_tahmasb_legend')}>
                افسانه تهماسب (دژ دیوان)
              </FLink>
            </li>
            <li><FLink onClick={() => onNavigate('orders')}>پیگیری سفارش‌ها و آپلود فیش بانکی</FLink></li>
          </ul>
        </div>

        {/* External Systems */}
        <div className="space-y-3">
          <strong className="text-[var(--cs-text)] text-xs block font-bold">سامانه‌های اونیتو</strong>
          <div className="space-y-2.5">
            <a
              href="https://music.onito.ir"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 bg-[var(--cs-surface)] p-2.5 rounded-2xl border border-[var(--cs-border-subtle)] hover:border-purple-500/30 transition-colors group"
            >
              <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                <Music className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[var(--cs-text)] font-bold text-xs">سامانه موزیک</div>
                <div className="text-[10px] text-[var(--cs-text-muted)] truncate" dir="ltr">music.onito.ir</div>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-[var(--cs-text-muted)] group-hover:text-purple-600 transition-colors" />
            </a>
            <a
              href="https://baordgame.onito.ir"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 bg-[var(--cs-surface)] p-2.5 rounded-2xl border border-[var(--cs-border-subtle)] hover:border-purple-500/30 transition-colors group"
            >
              <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[var(--cs-text)] font-bold text-xs">مرجع بردگیم‌ها</div>
                <div className="text-[10px] text-[var(--cs-text-muted)] truncate" dir="ltr">baordgame.onito.ir</div>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-[var(--cs-text-muted)] group-hover:text-purple-600 transition-colors" />
            </a>
          </div>
        </div>

      </div>

      {/* Bottom Bar */}
      <div className="border-t border-[var(--cs-border-subtle)] py-4 px-4 sm:px-6 lg:px-8 bg-[var(--cs-surface)] flex flex-col sm:flex-row items-center justify-between text-[11px] text-[var(--cs-text-muted)] gap-2">
        <p className="flex items-center gap-1">
          <span>تمامی حقوق متعلق به پلتفرم اونیتو است • ساخته‌شده با</span>
          <Heart className="w-3.5 h-3.5 text-purple-600 fill-purple-600" />
          <span>در ایران</span>
        </p>
      </div>

    </footer>
  );
};
