import React, { useState } from 'react';
import {
  Shield,
  X,
  Check,
  Layers,
  Plus,
  Minus,
  Sparkles,
  ShoppingCart,
  Info
} from 'lucide-react';
import { BoardGame, CardSleeve, CartSleeveSelection } from '../types';
import { formatToman, formatNumberFa } from '../lib/utils';

interface SleeveCalculatorModalProps {
  game: BoardGame | null;
  isOpen: boolean;
  onClose: () => void;
  onAddSleevesToCart: (game: BoardGame, sleeves: CartSleeveSelection[]) => void;
}

export const SleeveCalculatorModal: React.FC<SleeveCalculatorModalProps> = ({
  game,
  isOpen,
  onClose,
  onAddSleevesToCart
}) => {
  if (!isOpen || !game) return null;

  // Initialize selected pack quantities for each sleeve type required by this game
  const [sleeveSelections, setSleeveSelections] = useState<{ [sleeveId: string]: number }>(() => {
    const initial: { [key: string]: number } = {};
    game.sleeves.forEach(s => {
      // Calculate minimum packs needed based on card count and pack quantity
      const packsNeeded = Math.ceil(s.cardCount / s.packQuantity);
      initial[s.id] = packsNeeded;
    });
    return initial;
  });

  const updateQuantity = (sleeveId: string, delta: number) => {
    setSleeveSelections(prev => {
      const current = prev[sleeveId] || 0;
      const next = Math.max(0, current + delta);
      return { ...prev, [sleeveId]: next };
    });
  };

  const calculateTotalSleevePrice = () => {
    return game.sleeves.reduce((total, s) => {
      const count = sleeveSelections[s.id] || 0;
      return total + (count * s.pricePerPackToman);
    }, 0);
  };

  const handleAddAll = () => {
    const selected: CartSleeveSelection[] = [];
    game.sleeves.forEach(s => {
      const count = sleeveSelections[s.id] || 0;
      if (count > 0) {
        selected.push({
          sleeveId: s.id,
          name: s.name,
          packCount: count,
          pricePerPackToman: s.pricePerPackToman,
          sizeDescription: `${s.widthMm} × ${s.heightMm} میلی‌متر`
        });
      }
    });

    if (selected.length > 0) {
      onAddSleevesToCart(game, selected);
      onClose();
    }
  };

  const totalCards = game.sleeves.reduce((acc, s) => acc + s.cardCount, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
      <div
        id="sleeve-modal-container"
        className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-3xl p-6 sm:p-8 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Background glow */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <span>محاسبه‌گر هوشمند اسلیو و کاور کارت</span>
                <span className="text-xs bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded-full border border-blue-500/30">
                  {formatNumberFa(totalCards)} کارت در جعبه
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                برای بازی: <strong className="text-green-400">{game.titleFa}</strong>
              </p>
            </div>
          </div>

          <button
            id="close-sleeve-modal-btn"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Informational Banner */}
        <div className="my-4 p-3.5 rounded-xl bg-blue-950/40 border border-blue-800/40 flex items-start gap-2.5 text-xs text-blue-200">
          <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            کاورهای پیشنهادی با توجه به بانک اطلاعاتی BGG و ضخامت فیت کارت‌های این بازی انتخاب شده‌اند تا مانع آسیب، سایش دست و نفوذ مایعات به کارت‌ها شوند.
          </p>
        </div>

        {/* Sleeves List */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {game.sleeves.map((sleeve) => {
            const qty = sleeveSelections[sleeve.id] || 0;
            const recommendedPacks = Math.ceil(sleeve.cardCount / sleeve.packQuantity);

            return (
              <div
                key={sleeve.id}
                className="bg-slate-950/80 p-4 rounded-2xl border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-sm">{sleeve.name}</span>
                    <span className="bg-slate-800 text-green-400 text-[11px] font-mono px-2 py-0.5 rounded-md font-bold">
                      {sleeve.widthMm} × {sleeve.heightMm} mm
                    </span>
                  </div>

                  <div className="text-xs text-slate-400 flex items-center gap-3">
                    <span>تعداد کارت داخل بازی: <strong className="text-slate-200">{formatNumberFa(sleeve.cardCount)} عدد</strong></span>
                    <span>•</span>
                    <span>هر بسته: <strong className="text-slate-200">{sleeve.packQuantity} تایی</strong></span>
                    {sleeve.brand && (
                      <>
                        <span>•</span>
                        <span className="text-blue-400 font-medium">{sleeve.brand}</span>
                      </>
                    )}
                  </div>

                  <div className="text-xs text-slate-300 pt-1">
                    قیمت هر بسته: <strong className="text-green-400">{formatToman(sleeve.pricePerPackToman)}</strong>
                  </div>
                </div>

                {/* Quantity Controls */}
                <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-800">
                  <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-1">
                    <button
                      onClick={() => updateQuantity(sleeve.id, -1)}
                      className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors disabled:opacity-50"
                      disabled={qty <= 0}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-8 text-center font-bold text-white text-xs">
                      {formatNumberFa(qty)} بسته
                    </span>
                    <button
                      onClick={() => updateQuantity(sleeve.id, 1)}
                      className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {qty === recommendedPacks && (
                    <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/20">
                      <Check className="w-3 h-3" />
                      پوشش کامل
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer with Price Summary and Add to Cart */}
        <div className="pt-4 mt-4 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <span className="text-xs text-slate-400 block">مجموع مبلغ اسلیوهای انتخابی:</span>
            <span className="text-lg font-black text-green-400">
              {formatToman(calculateTotalSleevePrice())}
            </span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={onClose}
              className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 transition-colors"
            >
              انصراف
            </button>
            <button
              id="confirm-add-sleeves-btn"
              onClick={handleAddAll}
              disabled={calculateTotalSleevePrice() === 0}
              className="flex-1 sm:flex-initial bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white font-bold px-6 py-2.5 rounded-xl shadow-lg shadow-blue-500/20 transition-all flex items-center justify-center gap-2 text-xs"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>افزودن اسلیوها به سبد خرید</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
