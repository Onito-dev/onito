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

interface HomeGraphicGridProps {
  onNavigate: (tab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'profile' | 'music') => void;
  onOpenSleeveAdvisor?: (game?: any) => void;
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
      badgeColor: 'bg-amber-500 text-black',
      actionText: 'مشاهده پروژه‌ها',
      isExternal: false,
      onClick: () => onNavigate('kickstarter'),
      colSpan: 'col-span-12',
      height: 'h-[240px] sm:h-[320px]',
      icon: Flame
    },
    {
      id: 'shop-hub',
      title: 'فروشگاه بازی‌های آماده',
      subtitle: 'بردگیم‌های اورجینال و فیزیکی موجود در انبار با تحویل سریع',
      image: 'https://images.unsplash.com/photo-1632501641765-e568d28b0015?w=1200&auto=format&fit=crop&q=85',
      badge: 'تحویل فوری',
      badgeColor: 'bg-sky-500 text-black',
      actionText: 'ورود به فروشگاه',
      isExternal: false,
      onClick: () => onNavigate('shop'),
      colSpan: 'col-span-12 sm:col-span-7',
      height: 'h-[200px] sm:h-[260px]',
      icon: ShoppingBag
    },
    {
      id: 'music-hub',
      title: 'اتمسفر و موزیک بازی',
      subtitle: 'موزیک‌های حماسی دورهمی بردگیم در music.ontio.ir',
      image: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=900&auto=format&fit=crop&q=85',
      badge: 'music.ontio.ir',
      badgeColor: 'bg-purple-500/80 text-[color:var(--cs-white)]',
      actionText: 'پخش موزیک',
      isExternal: true,
      onClick: () => handleOpenExternal('https://music.ontio.ir'),
      colSpan: 'col-span-6 sm:col-span-5',
      height: 'h-[180px] sm:h-[260px]',
      icon: Music
    },
    {
      id: 'boardgame-hub',
      title: 'مرجع و دیتابیس بردگیم',
      subtitle: 'رتبه‌بندی و اطلاعات بازی‌ها در baordgame.onito.ir',
      image: 'https://images.unsplash.com/photo-1606167668584-78701c57f13d?w=900&auto=format&fit=crop&q=85',
      badge: 'baordgame.onito.ir',
      badgeColor: 'bg-blue-500/80 text-[color:var(--cs-white)]',
      actionText: 'بانک اطلاعات بازی‌ها',
      isExternal: true,
      onClick: () => handleOpenExternal('https://baordgame.onito.ir'),
      colSpan: 'col-span-6 sm:col-span-5',
      height: 'h-[180px] sm:h-[260px]',
      icon: Dices
    },
    {
      id: 'vendors-hub',
      title: 'ناشران و استودیوها',
      subtitle: 'تولیدکنندگان بازی و واریز مستقیم کارت‌به‌کارت',
      image: 'https://images.unsplash.com/photo-1528698827591-e19ccd7bc23d?w=900&auto=format&fit=crop&q=85',
      badge: 'تولیدکنندگان',
      badgeColor: 'bg-green-500/80 text-black',
      actionText: 'فهرست ناشران',
      isExternal: false,
      onClick: () => onNavigate('vendors'),
      colSpan: 'col-span-12 sm:col-span-7',
      height: 'h-[200px] sm:h-[260px]',
      icon: Building2
    }
  ];

  return (
    <section className="space-y-6">
      {/* Clean Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h2 className="min-w-0 text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight">
            بخش‌های اصلی پلتفرم
          </h2>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">
            پیش‌خرید اقساطی، فروشگاه بازی‌های رومیزی و سامانه‌های متصل
          </p>
        </div>

        {/* User Panel Link */}
        <button
          onClick={() => onNavigate('profile')}
          className="self-start sm:self-auto bg-[var(--cs-surface-raised)] hover:bg-lime-500 hover:text-black border border-white/10 px-4 py-2 rounded-2xl text-xs font-bold text-gray-200 flex items-center gap-2 transition-all group shrink-0 max-w-full"
        >
          <Wallet className="w-4 h-4 text-lime-400 group-hover:text-black transition-colors" />
          <span>پنل کاربری و اقساط</span>
          <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-1 transition-transform" />
        </button>
      </div>

      {/* Clean Minimalist Bento Cards with Big Typography & Full-Bleed Photos */}
      {/* Bento grid: full-width hero on top, alternating 7/5 rows below —
          two cards side-by-side even on mobile */}
      <div className="grid grid-cols-12 gap-3 sm:gap-5">
        {mainCards.map((card) => {
          const Icon = card.icon;
          const wide = card.colSpan.includes('col-span-12');
          return (
            <div
              key={card.id}
              onClick={card.onClick}
              className={`min-w-0 ${card.colSpan} ${card.height} relative rounded-2xl sm:rounded-3xl overflow-hidden border border-white/10 hover:border-lime-500/60 ${wide ? 'p-5 sm:p-8' : 'p-4 sm:p-6'} flex flex-col justify-between cursor-pointer group shadow-2xl transition-all duration-300 hover:shadow-lime-950/30 hover:-translate-y-1`}
            >
              {/* Full-bleed Photo Background with Dark Vignette */}
              <div className="absolute inset-0 z-0">
                <img
                  src={card.image}
                  alt={card.title}
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700 brightness-90 group-hover:brightness-100"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[var(--cs-hero-from)] via-[var(--cs-hero-via)] to-black/30" />
                <div className="absolute inset-0 bg-gradient-to-r from-[var(--cs-hero-side)] via-transparent to-transparent" />
              </div>

              {/* Top Tag & Icon */}
              <div className="relative z-10 flex items-center justify-between">
                <span className={`text-xs font-extrabold px-3 py-1 rounded-full ${card.badgeColor} shadow-md`}>
                  {card.badge}
                </span>

                <div className="w-10 h-10 rounded-2xl bg-black/40 backdrop-blur-md border border-white/15 flex items-center justify-center text-[var(--cs-white)] group-hover:text-lime-400 group-hover:bg-black/60 transition-colors">
                  <Icon className="w-5 h-5" />
                </div>
              </div>

              {/* Large Bold Typography at Bottom */}
              <div className="relative z-10 space-y-2">
                <h3 className={`${wide ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-2xl'} font-black on-media tracking-tight group-hover:text-lime-400 transition-colors flex items-center gap-2`}>
                  <span>{card.title}</span>
                  {card.isExternal && (
                    <ExternalLink className="w-5 h-5 text-white/60 group-hover:text-lime-400 transition-colors" />
                  )}
                </h3>

                <p className={`${wide ? 'block' : 'hidden sm:block'} text-xs sm:text-sm on-media-sub font-medium line-clamp-2 max-w-lg drop-shadow`}>
                  {card.subtitle}
                </p>

                <div className="pt-2 flex items-center gap-2 text-xs font-black text-lime-400">
                  <span>{card.actionText}</span>
                  {card.isExternal ? (
                    <ExternalLink className="w-4 h-4 group-hover:translate-x-[-2px] group-hover:translate-y-[-2px] transition-transform" />
                  ) : (
                    <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1.5 transition-transform" />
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
