import React from 'react';
import { SlidersHorizontal, SearchX } from 'lucide-react';
import { BoardGame } from '../types';
import { GameCard } from './GameCard';

interface ShopViewProps {
  games: BoardGame[];
  filteredGames: BoardGame[];
  categories: string[];
  mechanisms: string[];
  selectedCategory: string;
  setSelectedCategory: (c: string) => void;
  selectedMechanism: string;
  setSelectedMechanism: (m: string) => void;
  sortBy: 'bgg' | 'priceAsc' | 'priceDesc' | 'newest';
  setSortBy: (s: 'bgg' | 'priceAsc' | 'priceDesc' | 'newest') => void;
  searchQuery: string;
  onSelectGame: (id: string) => void;
  onOpenSleeveAdvisor: (g: BoardGame) => void;
  onAddToCart: (g: BoardGame) => void;
}

const SORT_LABELS: Record<ShopViewProps['sortBy'], string> = {
  bgg: 'رتبه BGG',
  priceAsc: 'ارزان‌ترین',
  priceDesc: 'گران‌ترین',
  newest: 'جدیدترین',
};

export const ShopView: React.FC<ShopViewProps> = ({
  games,
  filteredGames,
  categories,
  mechanisms,
  selectedCategory,
  setSelectedCategory,
  selectedMechanism,
  setSelectedMechanism,
  sortBy,
  setSortBy,
  searchQuery,
  onSelectGame,
  onOpenSleeveAdvisor,
  onAddToCart,
}) => {
  const hasFilters = selectedCategory !== 'همه' || selectedMechanism !== 'همه' || searchQuery !== '';

  return (
    <div className="max-w-7xl mx-auto p-6">
      <h1 className="text-2xl font-black text-white mb-1">فروشگاه</h1>
      <p className="text-sm text-gray-400 mb-6">
        {filteredGames.length} بازی از {games.length}
      </p>

      {/* Filter + sort bar */}
      <div className="space-y-3 mb-8">
        <div className="flex items-center gap-2 text-xs font-bold text-gray-400">
          <SlidersHorizontal className="w-4 h-4" />
          <span>دسته‌بندی</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setSelectedCategory(c)}
              aria-pressed={selectedCategory === c}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                selectedCategory === c
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'bg-[var(--cs-surface-raised)] text-gray-400 border border-white/10 hover:text-white'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs font-bold text-gray-400 pt-1">
          <SlidersHorizontal className="w-4 h-4" />
          <span>مکانیزم</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {mechanisms.map((m) => (
            <button
              key={m}
              onClick={() => setSelectedMechanism(m)}
              aria-pressed={selectedMechanism === m}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                selectedMechanism === m
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'bg-[var(--cs-surface-raised)] text-gray-400 border border-white/10 hover:text-white'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <label htmlFor="shop-sort" className="text-xs font-bold text-gray-400">
            مرتب‌سازی:
          </label>
          <select
            id="shop-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as ShopViewProps['sortBy'])}
            className="bg-[var(--cs-surface-raised)] text-gray-200 text-xs rounded-lg px-3 py-1.5 border border-white/10 focus:outline-none focus:border-sky-500/50"
          >
            {(Object.keys(SORT_LABELS) as ShopViewProps['sortBy'][]).map((s) => (
              <option key={s} value={s}>
                {SORT_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Grid or empty state */}
      {filteredGames.length > 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          {filteredGames.map((g) => (
            <GameCard
              key={g.id}
              game={g}
              onSelect={onSelectGame}
              onOpenSleeveAdvisor={onOpenSleeveAdvisor}
              onAddToCart={onAddToCart}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center border border-dashed border-white/10 rounded-2xl">
          <SearchX className="w-10 h-10 text-gray-500 mb-4" />
          <p className="text-lg font-bold text-gray-300 mb-2">بازی‌ای با این فیلترها پیدا نشد</p>
          <p className="text-sm text-gray-500 mb-6">
            {games.length === 0
              ? 'هنوز بازی‌ای به فروشگاه اضافه نشده است.'
              : 'ترکیب فیلترها نتیجه‌ای ندارد. فیلترها را ساده‌تر کنید.'}
          </p>
          {hasFilters && (
            <button
              onClick={() => {
                setSelectedCategory('همه');
                setSelectedMechanism('همه');
              }}
              className="px-4 py-2 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-500/40 text-xs font-bold hover:bg-sky-500/30 transition-colors"
            >
              پاک کردن فیلترها
            </button>
          )}
        </div>
      )}
    </div>
  );
};
