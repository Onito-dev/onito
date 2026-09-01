import React, { useState } from 'react';
import {
  Building2,
  ShieldCheck,
  Star,
  MapPin,
  CreditCard,
  Copy,
  Check,
  Globe,
  Send,
  Flame,
  Layers,
  ChevronRight,
  Sparkles
} from 'lucide-react';
import { Vendor, BoardGame, KickstarterCampaign } from '../types';
import { GameCard } from './GameCard';
import { KickstarterCard } from './KickstarterCard';

interface VendorDetailViewProps {
  vendor: Vendor;
  games: BoardGame[];
  campaigns: KickstarterCampaign[];
  onBack: () => void;
  onSelectGame: (gameId: string) => void;
  onSelectCampaign: (campaignId: string) => void;
  onOpenSleeveAdvisor: (game: BoardGame) => void;
  onAddToCart: (game: BoardGame) => void;
}

export const VendorDetailView: React.FC<VendorDetailViewProps> = ({
  vendor,
  games,
  campaigns,
  onBack,
  onSelectGame,
  onSelectCampaign,
  onOpenSleeveAdvisor,
  onAddToCart
}) => {
  const [copiedCard, setCopiedCard] = useState(false);
  const [copiedSheba, setCopiedSheba] = useState(false);

  const handleCopyCard = () => {
    navigator.clipboard?.writeText(vendor.bankCardInfo.cardNumber.replace(/-/g, ''));
    setCopiedCard(true);
    setTimeout(() => setCopiedCard(false), 2000);
  };

  const handleCopySheba = () => {
    navigator.clipboard?.writeText(vendor.bankCardInfo.shebaNumber);
    setCopiedSheba(true);
    setTimeout(() => setCopiedSheba(false), 2000);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in">

      {/* Top Breadcrumb */}
      <button
        id="vendor-back-btn"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-400 hover:text-green-400 transition-colors bg-slate-900/60 px-3 py-1.5 rounded-xl border border-slate-800"
      >
        <ChevronRight className="w-4 h-4" />
        <span>بازگشت به لیست ناشران</span>
      </button>

      {/* Vendor Profile Header Banner */}
      <div className="relative rounded-3xl overflow-hidden bg-slate-900 border border-slate-800 shadow-2xl">
        <div className="h-48 sm:h-64 relative">
          <img
            src={vendor.banner}
            alt={vendor.nameFa}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent" />
        </div>

        {/* Profile Info Overlay */}
        <div className="p-6 sm:p-8 -mt-20 relative z-10 space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4">

            <div className="flex flex-wrap items-end gap-4 min-w-0">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl overflow-hidden bg-slate-900 border-4 border-slate-950 shadow-2xl shrink-0">
                <img src={vendor.logo} alt={vendor.nameFa} className="w-full h-full object-cover" />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black text-white">{vendor.nameFa}</h1>
                  {vendor.verified && (
                    <span className="bg-emerald-500/20 text-emerald-400 p-1 rounded-full border border-emerald-500/30" title="ناشر تایید شده">
                      <ShieldCheck className="w-4 h-4" />
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 font-mono mt-0.5">{vendor.nameEn}</p>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 mt-2">
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-green-400" />
                    {vendor.city} (تاسیس {vendor.foundedYear})
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-green-400 fill-green-400" />
                    رضایت: {vendor.rating.toFixed(1)} / ۵
                  </span>
                </div>
              </div>
            </div>

            {/* Social Links */}
            <div className="flex flex-wrap items-center gap-2">
              {vendor.website && (
                <a
                  href={vendor.website}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2.5 bg-slate-800/80 hover:bg-slate-700 rounded-xl text-slate-300 hover:text-white transition-colors"
                  title="وبسایت رسمی"
                >
                  <Globe className="w-4 h-4" />
                </a>
              )}
              {vendor.telegram && (
                <span className="px-3 py-1.5 bg-sky-500/10 text-sky-400 text-xs font-bold rounded-xl border border-sky-500/20 flex items-center gap-1">
                  <Send className="w-3.5 h-3.5" />
                  {vendor.telegram}
                </span>
              )}
            </div>

          </div>

          <p className="text-xs sm:text-sm text-slate-300 max-w-4xl leading-relaxed">
            {vendor.descriptionFa}
          </p>

          {/* Official Bank Account Transparency Box */}
          <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800/80 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-green-400">
              <CreditCard className="w-4 h-4" />
              <span>اطلاعات حساب بانکی رسمی جهت واریز و کارت به کارت مستقیم:</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 block">نام بانک و صاحب حساب:</span>
                  <strong className="text-white font-bold">{vendor.bankCardInfo.bankName} - {vendor.bankCardInfo.accountHolderName}</strong>
                </div>
              </div>

              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 block">شماره کارت بانکی:</span>
                  <strong className="text-green-400 font-mono text-sm font-bold dir-ltr block text-right">
                    {vendor.bankCardInfo.cardNumber}
                  </strong>
                </div>
                <button
                  onClick={handleCopyCard}
                  className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
                  title="کپی شماره کارت"
                >
                  {copiedCard ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 block">شماره شبا (IBAN):</span>
                  <strong className="text-slate-300 font-mono text-[11px] dir-ltr block text-right">
                    {vendor.bankCardInfo.shebaNumber}
                  </strong>
                </div>
                <button
                  onClick={handleCopySheba}
                  className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
                  title="کپی شماره شبا"
                >
                  {copiedSheba ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Active Campaigns by this Vendor */}
      {campaigns.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-green-500" />
            <h2 className="text-lg font-bold text-white">کمپین‌های فعال کیک‌استارتر این ناشر</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {campaigns.map((camp) => (
              <KickstarterCard
                key={camp.id}
                campaign={camp}
                onSelect={onSelectCampaign}
              />
            ))}
          </div>
        </div>
      )}

      {/* Published Games Catalog */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="w-5 h-5 text-green-400" />
          <h2 className="text-lg font-bold text-white">بازی‌های منتشر شده و موجود در انبار ({games.length})</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {games.map((game) => (
            <GameCard
              key={game.id}
              game={game}
              onSelect={onSelectGame}
              onOpenSleeveAdvisor={onOpenSleeveAdvisor}
              onAddToCart={onAddToCart}
            />
          ))}
        </div>
      </div>

    </div>
  );
};
