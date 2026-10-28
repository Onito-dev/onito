'use client';

import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
import React from 'react';
import {
  Flame,
  ShoppingBag,
  Building2,
  Wallet,
  ArrowLeft,
  Clock,
  type LucideIcon
} from 'lucide-react';
import {
  KickstarterArt,
  ShopArt,
  VendorsArt
} from './HubArt';

interface HomeGraphicGridProps {
  onNavigate: (tab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'profile') => void;
  games?: any[];
  campaigns?: any[];
}

interface HubCard {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  /** false → the section is not ready and the card renders as "به‌زودی" (non-clickable) */
  active: boolean;
  isWide: boolean;
  onClick?: () => void;
  colSpan: string;
  height: string;
  icon: LucideIcon;
  Art: React.FC<{ className?: string }>;
  /** Visual variant: brand gradient hero vs. tinted surface tile */
  variant: 'gradient' | 'surface';
}

export const HomeGraphicGrid: React.FC<HomeGraphicGridProps> = ({
  onNavigate
}) => {
  const mainCards: HubCard[] = [
    {
      id: 'kickstarter-hub',
      title: 'پیش‌خرید و کیک‌استارتر',
      subtitle: 'حمایت جمعی و پیش‌خرید با تخفیف ویژه و پرداخت اقساطی',
      badge: 'اقساط ۳ مرحله‌ای',
      active: true,
      isWide: true,
      onClick: () => onNavigate('kickstarter'),
      colSpan: 'col-span-12',
      height: 'h-[220px] sm:h-[300px]',
      icon: Flame,
      Art: KickstarterArt,
      variant: 'gradient'
    },
    {
      id: 'shop-hub',
      title: 'فروشگاه بازی‌های آماده',
      subtitle: 'بردگیم‌های اورجینال و فیزیکی موجود در انبار با تحویل سریع',
      badge: 'تحویل فوری',
      active: true,
      isWide: false,
      onClick: () => onNavigate('shop'),
      colSpan: 'col-span-12 sm:col-span-6',
      height: 'h-[190px] sm:h-[250px]',
      icon: ShoppingBag,
      Art: ShopArt,
      variant: 'surface'
    },
    {
      id: 'vendors-hub',
      title: 'ناشران و استودیوها',
      subtitle: 'تولیدکنندگان بازی و واریز مستقیم کارت‌به‌کارت',
      badge: 'تولیدکنندگان',
      active: true,
      isWide: false,
      onClick: () => onNavigate('vendors'),
      colSpan: 'col-span-12 sm:col-span-6',
      height: 'h-[190px] sm:h-[250px]',
      icon: Building2,
      Art: VendorsArt,
      variant: 'surface'
    }
  ];

  return (
    <section className="space-y-4 sm:space-y-6">
      {/* Clean Header — compact on mobile */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-3">
        <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-[var(--cs-text)] tracking-tight">
          خرید بردگیم و بازی رومیزی
        </h1>

        {/* User Panel Link */}
        <StoreLink href={navPath('profile')}
          onSelect={() => onNavigate('profile')}
          className="bg-[var(--cs-surface)] hover:bg-gradient-to-r hover:from-violet-600 hover:to-purple-600 hover:text-white border border-[var(--cs-border-medium)] px-3 min-h-11 rounded-xl text-xs font-bold text-[var(--cs-text)] flex items-center gap-1.5 transition-all group shrink-0 shadow-xs"
        >
          <Wallet className="w-3.5 h-3.5 text-purple-600 group-hover:text-white transition-colors" />
          <span>پنل کاربری</span>
        </StoreLink>
      </div>

      {/* Bento grid cards */}
      <div className="grid grid-cols-12 gap-3 sm:gap-4">
        {mainCards.map((card) => {
          const Icon = card.icon;
          const Art = card.Art;
          const isGradient = card.variant === 'gradient';
          const isSoon = !card.active;

          return (
            <StoreLink href={navPath(card.id.replace('-hub', ''))}
              key={card.id}
              aria-disabled={isSoon}
              onSelect={card.onClick}
              className={`min-w-0 ${card.colSpan} ${card.height} relative rounded-2xl sm:rounded-3xl overflow-hidden ${card.isWide ? 'p-4 sm:p-7' : 'p-3.5 sm:p-5'} flex flex-col justify-between text-start group transition-all duration-300 ${
                isSoon
                  ? 'bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] select-none cursor-default'
                  : isGradient
                    ? 'cursor-pointer hover:-translate-y-0.5 shadow-lg shadow-black/10 dark:shadow-black/40 border border-white/10 hover:border-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cap-500)]'
                    : 'cursor-pointer bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] hover:border-[var(--cs-border-strong)] hover:-translate-y-0.5 shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-lg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cap-500)]'
              }`}
            >
              {/* ── Background layer: gradient / surface + dot grid ── */}
              <div aria-hidden className="pointer-events-none absolute inset-0">
                {isGradient ? (
                  <>
                    <div className="absolute inset-0 bg-gradient-to-t from-[var(--cap-800)] via-[var(--cap-700)] to-[var(--cap-500)]" />
                    <div className="absolute -top-24 right-1/4 h-56 w-56 rounded-full bg-white/20 blur-3xl opacity-60 group-hover:opacity-90 transition-opacity duration-500" />
                    {/* fine dot grid */}
                    <div className="absolute inset-0 text-white opacity-[0.12] [background-image:radial-gradient(currentColor_1px,transparent_1px)] [background-size:14px_14px]" />
                  </>
                ) : (
                  <>
                    <div className="absolute inset-0 bg-gradient-to-bl from-[var(--cs-surface)] via-[var(--cs-surface)] to-[var(--cs-surface-high)]" />
                    <div className="absolute inset-0 text-[var(--cap-500)] opacity-[0.06] [background-image:radial-gradient(currentColor_1px,transparent_1px)] [background-size:14px_14px]" />
                  </>
                )}
              </div>

              {/* ── Illustration (end/left side, cropped by the card edge) ── */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 -left-4 sm:-left-7 z-[1] transition-transform duration-500 ease-out origin-bottom-left group-hover:scale-[1.06] group-hover:-rotate-2"
              >
                <Art
                  className={`h-full w-auto ${
                    isSoon
                      ? 'opacity-35 grayscale'
                      : 'onito-float max-sm:opacity-80'
                  }`}
                />
              </div>

              {/* ── Legibility wash over the text (start) side ── */}
              {isGradient ? (
                <div aria-hidden className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-l from-[var(--cap-900)]/50 via-[var(--cap-900)]/10 to-transparent" />
              ) : (
                <div aria-hidden className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-l from-[var(--cs-surface)] via-[var(--cs-surface)]/55 to-transparent" />
              )}

              {/* ── Top row: badge / soon-chip + icon chip ── */}
              <div className="relative z-10 flex items-center justify-between">
                {isSoon ? (
                  <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-xs font-black px-2.5 sm:px-3 py-1 rounded-full whitespace-nowrap bg-[var(--cs-surface-high)] text-[var(--cs-text-muted)] border border-[var(--cs-border-subtle)]">
                    <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    به‌زودی
                  </span>
                ) : (
                  <span
                    dir="auto"
                    title={card.badge}
                    className={`text-[10px] sm:text-xs font-black px-2 sm:px-3 py-1 rounded-full whitespace-nowrap max-w-[75%] truncate ${
                      isGradient
                        ? 'bg-white/15 text-white border border-white/25 backdrop-blur-sm'
                        : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] border border-[var(--cs-border-medium)]'
                    }`}
                  >
                    {card.badge}
                  </span>
                )}

                <div
                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-2xl border flex items-center justify-center transition-colors ${
                    isSoon
                      ? 'bg-[var(--cs-surface-high)] border-[var(--cs-border-subtle)] text-[var(--cs-text-muted)]'
                      : isGradient
                        ? 'bg-white/15 border-white/25 text-white group-hover:bg-white/25 backdrop-blur-sm'
                        : 'bg-[var(--cs-surface-raised)] border-[var(--cs-border-medium)] text-[var(--cap-600)] dark:text-[var(--cap-300)] group-hover:bg-[var(--cs-surface-high)]'
                  }`}
                >
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
              </div>

              {/* ── Bottom typography ── */}
              <div className={`relative z-10 space-y-1 sm:space-y-1.5 ${card.isWide ? 'max-w-[68%]' : 'sm:max-w-[62%]'}`}>
                <h3
                  className={`${card.isWide ? 'text-xl sm:text-2xl' : 'text-base sm:text-xl'} font-black tracking-tight transition-colors ${
                    isSoon
                      ? 'text-[var(--cs-text-secondary)]'
                      : isGradient
                        ? 'on-media'
                        : 'text-[var(--cs-text)] group-hover:text-[var(--cap-600)] dark:group-hover:text-[var(--cap-300)]'
                  }`}
                >
                  {card.title}
                </h3>

                <p
                  className={`${card.isWide ? 'block' : 'hidden sm:block'} text-xs line-clamp-2 max-w-lg ${
                    isSoon
                      ? 'text-[var(--cs-text-muted)]'
                      : isGradient
                        ? 'on-media-sub'
                        : 'text-[var(--cs-text-muted)]'
                  }`}
                >
                  {card.subtitle}
                </p>

                {card.active && (
                  <div
                    className={`pt-1 flex items-center gap-1.5 text-xs font-black transition-colors ${
                      isGradient
                        ? 'text-white/85 group-hover:text-white'
                        : 'text-[var(--cap-600)] dark:text-[var(--cap-300)]'
                    }`}
                  >
                    <span>{card.id === 'kickstarter-hub' ? 'مشاهده پروژه‌ها' : card.id === 'shop-hub' ? 'ورود به فروشگاه' : 'فهرست ناشران'}</span>
                    <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-1 transition-transform" />
                  </div>
                )}
              </div>
            </StoreLink>
          );
        })}
      </div>
    </section>
  );
};
