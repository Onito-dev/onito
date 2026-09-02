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
      className="group min-w-0 bg-gradient-to-br from-sky-500/[0.04] to-[var(--cs-surface-raised)] hover:from-sky-500/[0.07] border border-sky-500/10 hover:border-sky-500/30 rounded-2xl overflow-hidden shadow-xl hover:shadow-sky-950/20 transition-all duration-300 flex flex-col justify-between"
    >
      {/* Cover Image & Badges — 4:3 keeps the card compact in dense grids */}
      <div
        onClick={() => onSelect(game.id)}
        className="relative aspect-[4/3] overflow-hidden bg-[var(--cs-canvas)] cursor-pointer"
      >
        <img
          src={game.images.cover}
          alt={game.titleFa}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />

        {/* Top Badges */}
        <div className="absolute top-3 right-3 left-3 flex items-center justify-between pointer-events-none">
          {game.isKickstarter ? (
            <span className="bg-lime-500 text-black text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              پیش‌ثبت‌نام تولید
            </span>
          ) : (
            <span className="bg-emerald-600 text-[color:var(--cs-white)] text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              موجود در انبار
            </span>
          )}

          {game.bggRank && (
            <span className="bg-[var(--cs-surface)]/90 backdrop-blur-md text-lime-400 text-[10px] font-bold px-2 py-0.5 rounded-full border border-lime-500/30">
              BGG #{game.bggRank}
            </span>
          )}
        </div>

        {/* Bottom Specs on Image — complexity hidden on tiny cards */}
        <div className="absolute bottom-2 right-2.5 left-2.5 flex items-center justify-between text-xs text-gray-200">
          <div className="flex items-center gap-1 bg-[var(--cs-surface)]/90 px-1.5 py-0.5 rounded-lg border border-white/10">
            <Star className="w-3 h-3 text-sky-400 fill-sky-400" />
            <span className="font-bold">{game.rating.toFixed(1)}</span>
            <span className="text-[10px] text-gray-400">({formatNumberFa(game.reviewsCount)})</span>
          </div>

          <span className={`hidden sm:block text-[10px] font-bold px-1.5 py-0.5 rounded-lg border ${complexity.color}`}>
            سختی: {game.complexityWeight.toFixed(1)} / ۵
          </span>
        </div>
      </div>

      {/* Main Content */}
      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between space-y-2.5 sm:space-y-3.5">

        <div>
          <div className="text-[10px] text-sky-400 font-bold mb-1 flex items-center gap-1">
            <span>{game.vendor?.nameFa || 'ناشر اختصاصی'}</span>
            <span className="text-gray-600">•</span>
            <span className="text-gray-400">{game.yearPublished}</span>
          </div>

          <h3
            onClick={() => onSelect(game.id)}
            className="text-sm sm:text-base font-bold text-white line-clamp-1 group-hover:text-sky-400 transition-colors cursor-pointer"
          >
            {game.titleFa}
          </h3>
          <p className="text-[11px] text-gray-400 line-clamp-1 mt-0.5 font-mono">
            {game.titleEn}
          </p>
        </div>

        {/* BGG Technical Quick Bar */}
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2 bg-[var(--cs-surface)] p-1.5 sm:p-2.5 rounded-xl border border-white/5 text-[11px]">
          <div className="flex items-center gap-1.5 text-gray-300">
            <Users className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">{game.minPlayers} تا {game.maxPlayers} نفر</span>
          </div>
          <div className="flex items-center gap-1.5 text-gray-300">
            <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">{game.minPlaytime} - {game.maxPlaytime} دقیقه</span>
          </div>
        </div>

        {/* Price & Action */}
        <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            {game.originalPriceToman && game.originalPriceToman > game.priceToman && (
              <span className="text-[11px] text-gray-500 line-through block">
                {formatToman(game.originalPriceToman)}
              </span>
            )}
            <span className="text-sm sm:text-base font-extrabold text-sky-400 truncate block">
              {formatToman(game.priceToman)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id={`quick-add-btn-${game.id}`}
              onClick={(e) => { e.stopPropagation(); onAddToCart(game); }}
              className="bg-sky-600 hover:bg-sky-500 text-[color:var(--cs-white)] p-2 sm:p-2.5 rounded-xl font-bold shadow-md shadow-sky-950/40 transition-transform active:scale-95 flex items-center justify-center"
              title="افزودن به سبد خرید"
            >
              <ShoppingCart className="w-4 h-4" />
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
