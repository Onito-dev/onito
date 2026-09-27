'use client';

import React from 'react';
import {
  Flame,
  ShoppingBag,
  Dices,
  Music,
  Building2,
  Wallet,
  ArrowLeft,
  ExternalLink
} from 'lucide-react';
import { imageSrcSet } from '../lib/utils';

interface HomeGraphicGridProps {
  onNavigate: (tab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'profile' | 'music') => void;
  games?: any[];
  campaigns?: any[];
}

export const HomeGraphicGrid: React.FC<HomeGraphicGridProps> = ({
  onNavigate
}) => {
  const handleOpenExternal = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const mainCards = [
    {
      id: 'kickstarter-hub',
      title: 'پیش‌خرید و کیک‌استارتر',
      subtitle: 'حمایت جمعی و پیش‌خرید با تخفیف ویژه و پرداخت اقساطی',
      image: 'https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=1200&auto=format&fit=crop&q=85',
      badge: 'اقساط ۳ مرحله‌ای',
      badgeColor: 'bg-gradient-to-r from-violet-600 to-purple-600 text-white',
      actionText: 'مشاهده پروژه‌ها',
      isExternal: false,
      onClick: () => onNavigate('kickstarter'),
      colSpan: 'col-span-12',
      height: 'h-[220px] sm:h-[300px]',
      icon: Flame
    },
    {
      id: 'shop-hub',
      title: 'فروشگاه بازی‌های آماده',
      subtitle: 'بردگیم‌های اورجینال و فیزیکی موجود در انبار با تحویل سریع',
      image: 'https://images.unsplash.com/photo-1632501641765-e568d28b0015?w=1200&auto=format&fit=crop&q=85',
      badge: 'تحویل فوری',
      badgeColor: 'bg-purple-600 text-white',
      actionText: 'ورود به فروشگاه',
      isExternal: false,
      onClick: () => onNavigate('shop'),
      colSpan: 'col-span-12 sm:col-span-7',
      height: 'h-[190px] sm:h-[250px]',
      icon: ShoppingBag
    },
    {
      id: 'music-hub',
      title: 'اتمسفر و موزیک بازی',
      subtitle: 'موزیک‌های حماسی دورهمی بردگیم در music.onito.ir',
      image: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=900&auto=format&fit=crop&q=85',
      badge: 'music.onito.ir',
      badgeColor: 'bg-purple-700 text-white',
      actionText: 'پخش موزیک',
      isExternal: true,
      onClick: () => handleOpenExternal('https://music.onito.ir'),
      colSpan: 'col-span-6 sm:col-span-5',
      height: 'h-[170px] sm:h-[250px]',
      icon: Music
    },
    {
      id: 'boardgame-hub',
      title: 'مرجع و دیتابیس بردگیم',
      subtitle: 'رتبه‌بندی و اطلاعات بازی‌ها در baordgame.onito.ir',
      image: 'https://images.unsplash.com/photo-1606167668584-78701c57f13d?w=900&auto=format&fit=crop&q=85',
      badge: 'baordgame.onito.ir',
      badgeColor: 'bg-purple-800 text-white',
      actionText: 'بانک اطلاعات بازی‌ها',
      isExternal: true,
      onClick: () => handleOpenExternal('https://baordgame.onito.ir'),
      colSpan: 'col-span-6 sm:col-span-5',
      height: 'h-[170px] sm:h-[250px]',
      icon: Dices
    },
    {
      id: 'vendors-hub',
      title: 'ناشران و استودیوها',
      subtitle: 'تولیدکنندگان بازی و واریز مستقیم کارت‌به‌کارت',
      image: 'https://images.unsplash.com/photo-1528698827591-e19ccd7bc23d?w=900&auto=format&fit=crop&q=85',
      badge: 'تولیدکنندگان',
      badgeColor: 'bg-violet-700 text-white',
      actionText: 'فهرست ناشران',
      isExternal: false,
      onClick: () => onNavigate('vendors'),
      colSpan: 'col-span-12 sm:col-span-7',
      height: 'h-[190px] sm:h-[250px]',
      icon: Building2
    }
  ];

  return (
    <section className="space-y-4 sm:space-y-6">
      {/* Clean Header — compact on mobile */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-3">
        <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-[var(--cs-text)] tracking-tight">
          بخش‌های اصلی
        </h2>

        {/* User Panel Link */}
        <button
          onClick={() => onNavigate('profile')}
          className="bg-[var(--cs-surface)] hover:bg-gradient-to-r hover:from-violet-600 hover:to-purple-600 hover:text-white border border-[var(--cs-border-medium)] px-3 min-h-11 rounded-xl text-xs font-bold text-[var(--cs-text)] flex items-center gap-1.5 transition-all group shrink-0 shadow-xs"
        >
          <Wallet className="w-3.5 h-3.5 text-purple-600 group-hover:text-white transition-colors" />
          <span>پنل کاربری</span>
        </button>
      </div>

      {/* Bento grid cards */}
      <div className="grid grid-cols-12 gap-3 sm:gap-4">
        {mainCards.map((card) => {
          const Icon = card.icon;
          const wide = card.colSpan.includes('col-span-12');
          return (
            <div
              key={card.id}
              onClick={card.onClick}
              className={`min-w-0 ${card.colSpan} ${card.height} relative rounded-2xl sm:rounded-3xl overflow-hidden border border-purple-500/10 hover:border-purple-500/40 ${wide ? 'p-4 sm:p-7' : 'p-3.5 sm:p-5'} flex flex-col justify-between cursor-pointer group shadow-lg transition-all duration-300 hover:shadow-purple-950/20 hover:-translate-y-0.5`}
            >
              {/* Full-bleed Photo Background with Dark Vignette */}
              <div className="absolute inset-0 z-0">
                <img
                  src={card.image}
                  alt={card.title}
                  loading="lazy"
                  decoding="async"
                  width={900}
                  height={600}
                  srcSet={imageSrcSet(card.image, [340, 480, 640, 900])}
                  sizes="(min-width: 1024px) 60vw, (min-width: 640px) 55vw, 100vw"
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700 brightness-90 group-hover:brightness-100"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[var(--cs-hero-from)] via-[var(--cs-hero-via)] to-black/30" />
                <div className="absolute inset-0 bg-gradient-to-r from-[var(--cs-hero-side)] via-transparent to-transparent" />
              </div>

              {/* Top Tag & Icon — smaller badges on mobile to avoid wrapping */}
              <div className="relative z-10 flex items-center justify-between">
                {/* dir="auto" keeps Latin domains reading LTR so the ellipsis
                    lands at the end (“baordgame.onit…”) instead of eating the
                    first characters. */}
                <span dir="auto" title={card.badge} className={`text-[10px] sm:text-xs font-black px-2 sm:px-3 py-1 rounded-full whitespace-nowrap max-w-[75%] truncate ${card.badgeColor} shadow-md`}>
                  {card.badge}
                </span>

                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-black/40 backdrop-blur-md border border-white/20 flex items-center justify-center text-white group-hover:text-purple-300 group-hover:bg-purple-900/60 transition-colors">
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
              </div>

              {/* Large Bold Typography at Bottom */}
              <div className="relative z-10 space-y-1 sm:space-y-1.5">
                <h3 className={`${wide ? 'text-xl sm:text-2xl' : 'text-base sm:text-xl'} font-black on-media tracking-tight group-hover:text-purple-300 transition-colors flex items-center gap-1.5`}>
                  <span>{card.title}</span>
                  {card.isExternal && (
                    <ExternalLink className="w-4 h-4 text-white/70 group-hover:text-purple-300 transition-colors" />
                  )}
                </h3>

                <p className={`${wide ? 'block' : 'hidden sm:block'} text-xs on-media-sub font-medium line-clamp-2 max-w-lg drop-shadow`}>
                  {card.subtitle}
                </p>

                <div className="pt-1 flex items-center gap-1.5 text-xs font-black text-purple-300 group-hover:text-white transition-colors">
                  <span>{card.actionText}</span>
                  {card.isExternal ? (
                    <ExternalLink className="w-3.5 h-3.5 group-hover:translate-x-[-2px] group-hover:translate-y-[-2px] transition-transform" />
                  ) : (
                    <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-1 transition-transform" />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
