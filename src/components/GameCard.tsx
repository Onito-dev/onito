'use client';

import { CatalogImage } from './CatalogImage';
import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
import React from 'react';
import {
  Users,
  Clock,
  Layers,
  Star,
  Sparkles,
  ShoppingCart,
  CheckCircle2,
  Package,
  PackageX
} from 'lucide-react';
import { BoardGame } from '../types';
import { formatToman, getComplexityLabel, formatNumberFa, imageSrcSet, primaryNameFa, formatGameRange } from '../lib/utils';

interface GameCardProps {
  game: BoardGame;
  onSelect: (gameId: string) => void;
  onAddToCart: (game: BoardGame) => void;
}

export const GameCard: React.FC<GameCardProps> = ({
  game,
  onSelect,
  onAddToCart
}) => {
  const complexity = getComplexityLabel(game.complexityWeight);
  const vendorName = game.vendor?.nameFa || 'ناشر اختصاصی';
  // «به‌زودی» games are announced in the store but not released, so the card
  // must not offer «افزودن به سبد خرید» for them.
  const isComingSoon = Boolean(game.isComingSoon);
  const canOrder = game.inStock && !isComingSoon;

  return (
    <div
      id={`game-card-${game.id}`}
      className="group min-w-0 bg-[var(--cs-surface)] border border-purple-500/10 hover:border-purple-500/40 rounded-2xl sm:rounded-3xl overflow-hidden shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-lg)] hover:-translate-y-1 transition-all duration-300 ease-out flex flex-col justify-between"
    >
      {/* Cover Image & Badges */}
      <StoreLink href={catalogPath('shop', game)}
        onSelect={() => onSelect(game.id)}
        className="block relative aspect-[4/3] overflow-hidden bg-[var(--cs-surface-deep)] cursor-pointer"
      >
        <CatalogImage
          src={game.images.cover}
          alt={game.titleFa}
          loading="lazy"
          decoding="async"
          width={800}
          height={600}
          srcSet={imageSrcSet(game.images.cover, [240, 320, 480, 640, 800])}
          sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
          className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ${
            !game.inStock ? 'opacity-50 grayscale' : ''
          }`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />

        {/* Top Badges */}
        <div className="absolute top-2.5 right-2.5 left-2.5 flex items-center justify-between pointer-events-none">
          {game.isKickstarter ? (
            <span className="bg-gradient-to-r from-violet-600 to-purple-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              پیش‌خرید
            </span>
          ) : isComingSoon ? (
            <span className="bg-amber-500 text-white text-[10px] font-bold px-2 sm:px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1 whitespace-nowrap">
              <Clock className="w-3 h-3 shrink-0" />
              به‌زودی
            </span>
          ) : !game.inStock ? (
            // Sold-out: card stays listed, only the badge changes. Cover is
            // dimmed (see the img overlay) so the state reads at a glance.
            <span className="bg-zinc-900/90 text-zinc-200 text-[10px] font-bold px-2 sm:px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1 whitespace-nowrap">
              <PackageX className="w-3 h-3 shrink-0" />
              ناموجود
            </span>
          ) : (
            <span className="bg-emerald-600 text-white text-[10px] font-bold px-2 sm:px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1 whitespace-nowrap">
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              <span className="sm:hidden">موجود</span>
              <span className="hidden sm:inline">موجود در انبار</span>
            </span>
          )}

          {/* dir="ltr" so the rank reads “#38 BGG”, not the bidi-flipped “BGG #38”. */}
          {game.bggRank && (
            <span dir="ltr" className="bg-[var(--cs-surface)]/90 backdrop-blur-md text-purple-600 dark:text-purple-400 text-[10px] font-bold px-2 py-0.5 rounded-full border border-purple-500/30 whitespace-nowrap shrink-0">
              #{game.bggRank} BGG
            </span>
          )}
        </div>

        {/* Bottom Specs on Image */}
        <div className="absolute bottom-2 right-2.5 left-2.5 flex items-center justify-between text-xs text-white">
          <div className="flex items-center gap-1 bg-black/50 backdrop-blur-md px-2 py-0.5 rounded-lg border border-white/15">
            <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
            <span className="font-bold text-[11px]">{game.rating.toFixed(1)}</span>
            <span className="text-[10px] text-white/70">({formatNumberFa(game.reviewsCount)})</span>
          </div>

          <span className={`hidden sm:block text-[10px] font-bold px-1.5 py-0.5 rounded-lg border backdrop-blur-md bg-black/40 ${complexity.color}`}>
            سختی: {game.complexityWeight.toFixed(1)}
          </span>
        </div>
      </StoreLink>

      {/* Main Content */}
      <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between space-y-2.5 sm:space-y-3">

        <div>
          {/* Vendor truncates; the year never shrinks or wraps — with the old
              global `overflow-wrap: anywhere` a 170px card split “2023” into
              “202” / “3” and clipped the tail. */}
          <div className="text-[10px] text-purple-600 dark:text-purple-400 font-bold mb-0.5 flex items-center gap-1 min-w-0">
            <span className="truncate sm:hidden">{primaryNameFa(vendorName)}</span>
            <span className="truncate hidden sm:inline">{vendorName}</span>
            <span className="opacity-40 shrink-0">•</span>
            <span className="text-[var(--cs-text-muted)] shrink-0 whitespace-nowrap">{game.yearPublished}</span>
          </div>

          <h3
            className="text-sm sm:text-base font-black text-[var(--cs-text)] line-clamp-1 group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors cursor-pointer"
          ><StoreLink href={catalogPath('shop', game)} onSelect={() => onSelect(game.id)}>
            {game.titleFa}
          </StoreLink></h3>
          <p className="text-[11px] text-[var(--cs-text-muted)] line-clamp-1 font-mono">
            {game.titleEn}
          </p>
        </div>

        {/* Technical Specs Bar — one column on narrow cards so “۶۰-۹۰ دقیقه”
            and “۲ تا ۴ نفر” are never ellipsised into “0-90” / “4 تا 2”. */}
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-1.5 bg-[var(--cs-surface-deep)] p-2 rounded-xl border border-[var(--cs-border-subtle)] text-[11px]">
          <div className="flex items-center gap-1.5 text-[var(--cs-text-secondary)]">
            <Users className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
            <span className="truncate">{formatGameRange(game.minPlayers, game.maxPlayers, 'نفر')}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[var(--cs-text-secondary)]">
            <Clock className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
            <span className="truncate">{formatGameRange(game.minPlaytime, game.maxPlaytime, 'دقیقه')}</span>
          </div>
        </div>

        {/* Price & Action */}
        {/* Price wraps as a whole when the 44px CTA leaves no room, instead of
            being cut off by the card's overflow-hidden on a 170px card. */}
        <div className="pt-2 border-t border-[var(--cs-border-subtle)] flex flex-wrap items-center justify-between gap-1.5">
          <div className="min-w-0">
            {/* The pre-discount price is the proof a discount exists, so it is
                no longer the faintest, smallest line on the card. */}
            {game.originalPriceToman && game.originalPriceToman > game.priceToman && (
              <span className="text-xs font-bold text-[var(--cs-text-secondary)] line-through decoration-rose-500/70 decoration-2 block leading-tight whitespace-nowrap">
                {formatToman(game.originalPriceToman)}
              </span>
            )}
            <span className="text-[13px] sm:text-base font-black text-purple-700 dark:text-purple-300 block whitespace-nowrap">
              {formatToman(game.priceToman)}
            </span>
          </div>

          <button
            id={`quick-add-btn-${game.id}`}
            onClick={(e) => { e.stopPropagation(); onAddToCart(game); }}
            disabled={!canOrder}
            className={`ms-auto p-2.5 min-w-11 min-h-11 rounded-xl font-bold transition-all flex items-center justify-center shrink-0 ${
              canOrder
                ? 'bg-gradient-to-br from-violet-600 to-purple-600 hover:from-violet-500 hover:to-fuchsia-500 text-white shadow-md shadow-purple-600/30 hover:shadow-lg hover:shadow-purple-600/40 active:scale-95'
                : 'bg-[var(--cs-surface-deep)] text-[var(--cs-text-muted)] cursor-not-allowed border border-[var(--cs-border-subtle)]'
            }`}
            title={canOrder ? 'افزودن به سبد خرید' : isComingSoon ? 'به‌زودی — فعلاً قابل سفارش نیست' : 'ناموجود'}
            aria-label={canOrder ? 'افزودن به سبد خرید' : isComingSoon ? 'به‌زودی — فعلاً قابل سفارش نیست' : 'ناموجود'}
            aria-disabled={!canOrder}
          >
            {canOrder ? <ShoppingCart className="w-4 h-4" /> : isComingSoon ? <Clock className="w-4 h-4" /> : <PackageX className="w-4 h-4" />}
          </button>
        </div>

      </div>
    </div>
  );
};
