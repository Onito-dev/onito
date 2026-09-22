'use client';

import React from 'react';
import {
  Users,
  Clock,
  Layers,
  Star,
  Sparkles,
  ShoppingCart,
  CheckCircle2,
  Package
} from 'lucide-react';
import { BoardGame } from '../types';
import { formatToman, getComplexityLabel, formatNumberFa } from '../lib/utils';

interface GameCardProps {
  game: BoardGame;
  onSelect: (gameId: string) => void;
  onAddToCart: (game: BoardGame) => void;
  onOpenSleeveAdvisor?: (game: BoardGame) => void;
}

export const GameCard: React.FC<GameCardProps> = ({
  game,
  onSelect,
  onAddToCart
}) => {
  const complexity = getComplexityLabel(game.complexityWeight);

  return (
    <div
      id={`game-card-${game.id}`}
      className="group min-w-0 bg-[var(--cs-surface)] border border-purple-500/10 hover:border-purple-500/40 rounded-2xl sm:rounded-3xl overflow-hidden shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-lg)] hover:-translate-y-1 transition-all duration-300 ease-out flex flex-col justify-between"
    >
      {/* Cover Image & Badges */}
      <div
        onClick={() => onSelect(game.id)}
        className="relative aspect-[4/3] overflow-hidden bg-[var(--cs-surface-deep)] cursor-pointer"
      >
        <img
          src={game.images.cover}
          alt={game.titleFa}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />

        {/* Top Badges */}
        <div className="absolute top-2.5 right-2.5 left-2.5 flex items-center justify-between pointer-events-none">
          {game.isKickstarter ? (
            <span className="bg-gradient-to-r from-violet-600 to-purple-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              پیش‌خرید
            </span>
          ) : (
            <span className="bg-emerald-600 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              موجود در انبار
            </span>
          )}

          {game.bggRank && (
            <span className="bg-[var(--cs-surface)]/90 backdrop-blur-md text-purple-600 dark:text-purple-400 text-[10px] font-bold px-2 py-0.5 rounded-full border border-purple-500/30">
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
      </div>

      {/* Main Content */}
      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between space-y-2.5 sm:space-y-3">

        <div>
          <div className="text-[10px] text-purple-600 dark:text-purple-400 font-bold mb-0.5 flex items-center gap-1">
            <span>{game.vendor?.nameFa || 'ناشر اختصاصی'}</span>
            <span className="opacity-40">•</span>
            <span className="text-[var(--cs-text-muted)]">{game.yearPublished}</span>
          </div>

          <h3
            onClick={() => onSelect(game.id)}
            className="text-sm sm:text-base font-black text-[var(--cs-text)] line-clamp-1 group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors cursor-pointer"
          >
            {game.titleFa}
          </h3>
          <p className="text-[11px] text-[var(--cs-text-muted)] line-clamp-1 font-mono">
            {game.titleEn}
          </p>
        </div>

        {/* Technical Specs Bar */}
        <div className="grid grid-cols-2 gap-1.5 bg-[var(--cs-surface-deep)] p-2 rounded-xl border border-[var(--cs-border-subtle)] text-[11px]">
          <div className="flex items-center gap-1.5 text-[var(--cs-text-secondary)]">
            <Users className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
            <span className="truncate">{game.minPlayers} تا {game.maxPlayers} نفر</span>
          </div>
          <div className="flex items-center gap-1.5 text-[var(--cs-text-secondary)]">
            <Clock className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
            <span className="truncate">{game.minPlaytime}-{game.maxPlaytime} دقیقه</span>
          </div>
        </div>

        {/* Price & Action */}
        <div className="pt-2 border-t border-[var(--cs-border-subtle)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            {game.originalPriceToman && game.originalPriceToman > game.priceToman && (
              <span className="text-[10px] text-[var(--cs-text-muted)] line-through block leading-tight">
                {formatToman(game.originalPriceToman)}
              </span>
            )}
            <span className="text-sm sm:text-base font-black text-purple-700 dark:text-purple-300 truncate block">
              {formatToman(game.priceToman)}
            </span>
          </div>

          <button
            id={`quick-add-btn-${game.id}`}
            onClick={(e) => { e.stopPropagation(); onAddToCart(game); }}
            className="bg-gradient-to-br from-violet-600 to-purple-600 hover:from-violet-500 hover:to-fuchsia-500 text-white p-2.5 rounded-xl font-bold shadow-md shadow-purple-600/30 hover:shadow-lg hover:shadow-purple-600/40 active:scale-95 transition-all flex items-center justify-center shrink-0"
            title="افزودن به سبد خرید"
            aria-label="افزودن به سبد خرید"
          >
            <ShoppingCart className="w-4 h-4" />
          </button>
        </div>

      </div>
    </div>
  );
};
