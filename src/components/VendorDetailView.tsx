import { CatalogImage } from './CatalogImage';
import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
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
  onAddToCart: (game: BoardGame) => void;
}

export const VendorDetailView: React.FC<VendorDetailViewProps> = ({
  vendor,
  games,
  campaigns,
  onBack,
  onSelectGame,
  onSelectCampaign,
  onAddToCart
}) => {
  const [copiedCard, setCopiedCard] = useState(false);
  const [copiedSheba, setCopiedSheba] = useState(false);

  // The bank info can be absent (a publisher nobody has filled in yet), so never
  // touch it without a guard: an undefined cardNumber used to crash the copy
  // button and render an empty box.
  const bankInfo = vendor.bankCardInfo;
  const cardNumber = bankInfo?.cardNumber || '';
  const shebaNumber = bankInfo?.shebaNumber || '';
  const hasBankInfo = Boolean(cardNumber || shebaNumber || bankInfo?.accountHolderName);

  const handleCopyCard = () => {
    if (!cardNumber) return;
    navigator.clipboard?.writeText(cardNumber.replace(/\D/g, ''));
    setCopiedCard(true);
    setTimeout(() => setCopiedCard(false), 2000);
  };

  const handleCopySheba = () => {
    if (!shebaNumber) return;
    navigator.clipboard?.writeText(shebaNumber);
    setCopiedSheba(true);
    setTimeout(() => setCopiedSheba(false), 2000);
  };

  return (
    <div data-store-page="VendorDetailView" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in">

      {/* Top Breadcrumb */}
      <StoreLink href={"/vendors"}
        id="vendor-back-btn"
        onSelect={onBack}
        className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--cs-text-muted)] hover:text-purple-600 dark:hover:text-purple-400 transition-colors bg-[var(--cs-surface)] px-3.5 py-2 rounded-xl border border-[var(--cs-border-subtle)] shadow-xs"
      >
        <ChevronRight className="w-4 h-4" />
        <span>بازگشت به لیست ناشران</span>
      </StoreLink>

      {/* Vendor Profile Header Banner */}
      <div className="relative rounded-3xl overflow-hidden bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] shadow-xl">
        <div className="h-48 sm:h-64 relative">
          <CatalogImage
            src={vendor.banner}
            alt={vendor.nameFa}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--cs-hero-from)] via-[var(--cs-hero-via)] to-transparent" />
        </div>

        {/* Profile Info Overlay — only the logo overlaps the banner, so the
            name/meta always sit on the theme surface and stay readable in
            both modes. */}
        <div className="p-6 sm:p-8 relative z-10 space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 pt-7 sm:pt-9">

            <div className="flex flex-wrap items-end gap-4 min-w-0">
              <div className="absolute -top-20 right-6 sm:right-8 w-24 h-24 sm:w-28 sm:h-28 rounded-3xl overflow-hidden bg-[var(--cs-surface)] border-4 border-[var(--cs-surface)] shadow-2xl">
                <CatalogImage src={vendor.logo} alt={vendor.nameFa} className="w-full h-full object-cover" />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black text-[var(--cs-text)]">{vendor.nameFa}</h1>
                  {vendor.verified && (
                    <span className="bg-purple-500/15 text-purple-700 dark:text-purple-300 p-1 rounded-full border border-purple-500/30" title="ناشر تایید شده">
                      <ShieldCheck className="w-4 h-4" />
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--cs-text-muted)] font-mono mt-0.5">{vendor.nameEn}</p>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--cs-text-secondary)] mt-2">
                  <span className="flex items-center gap-1 font-medium">
                    <MapPin className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    {vendor.city} (تاسیس {vendor.foundedYear})
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1 font-medium">
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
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
                  className="p-2.5 bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] rounded-xl text-[var(--cs-text-secondary)] hover:text-purple-600 dark:hover:text-purple-400 border border-[var(--cs-border-subtle)] transition-colors"
                  title="وبسایت رسمی"
                >
                  <Globe className="w-4 h-4" />
                </a>
              )}
              {vendor.telegram && (
                <span className="px-3 py-1.5 bg-purple-500/10 text-purple-700 dark:text-purple-300 text-xs font-bold rounded-xl border border-purple-500/20 flex items-center gap-1 font-mono">
                  <Send className="w-3.5 h-3.5" />
                  {vendor.telegram}
                </span>
              )}
            </div>

          </div>

          <p className="text-xs sm:text-sm text-[var(--cs-text-secondary)] max-w-4xl leading-relaxed">
            {vendor.descriptionFa}
          </p>

          {/* Official Bank Account Transparency Box */}
          <div className="bg-[var(--cs-surface-raised)] p-5 rounded-2xl border border-[var(--cs-border-subtle)] space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-purple-700 dark:text-purple-300">
              <CreditCard className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>اطلاعات حساب بانکی رسمی جهت واریز و کارت به کارت مستقیم:</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-[var(--cs-surface)] p-3 rounded-xl border border-[var(--cs-border-subtle)] flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">نام بانک و صاحب حساب:</span>
                  <strong className="text-[var(--cs-text)] font-bold">
                    {[bankInfo?.bankName, bankInfo?.accountHolderName].filter(Boolean).join(' - ') || 'ثبت نشده'}
                  </strong>
                </div>
              </div>

              <div className="bg-[var(--cs-surface)] p-3 rounded-xl border border-[var(--cs-border-subtle)] flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">شماره کارت بانکی:</span>
                  {cardNumber ? (
                    <strong className="text-purple-700 dark:text-purple-400 font-mono text-sm font-bold dir-ltr block text-right">
                      {cardNumber}
                    </strong>
                  ) : (
                    <strong className="text-amber-600 dark:text-amber-400 text-[11px] font-bold block">
                      ثبت نشده — با پشتیبانی تماس بگیرید
                    </strong>
                  )}
                </div>
                <button
                  onClick={handleCopyCard}
                  disabled={!cardNumber}
                  className="p-1.5 bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)] hover:text-purple-600 dark:hover:text-purple-400 rounded-lg border border-[var(--cs-border-subtle)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  title="کپی شماره کارت"
                >
                  {copiedCard ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="bg-[var(--cs-surface)] p-3 rounded-xl border border-[var(--cs-border-subtle)] flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-[var(--cs-text-muted)] block font-medium">شماره شبا (IBAN):</span>
                  {shebaNumber ? (
                    <strong className="text-[var(--cs-text-secondary)] font-mono text-[11px] dir-ltr block text-right">
                      {shebaNumber}
                    </strong>
                  ) : (
                    <strong className="text-[var(--cs-text-muted)] text-[11px] font-bold block dir-ltr text-right">
                      —
                    </strong>
                  )}
                </div>
                <button
                  onClick={handleCopySheba}
                  disabled={!shebaNumber}
                  className="p-1.5 bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)] hover:text-purple-600 dark:hover:text-purple-400 rounded-lg border border-[var(--cs-border-subtle)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  title="کپی شماره شبا"
                >
                  {copiedSheba ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            {!hasBankInfo && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                این ناشر هنوز شماره کارت خود را ثبت نکرده است؛ پرداخت کارت‌به‌کارت برای محصولات او ممکن نیست.
              </p>
            )}
          </div>

        </div>
      </div>

      {/* Active Campaigns by this Vendor */}
      {campaigns.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            <h2 className="text-lg font-bold text-[var(--cs-text)]">کمپین‌های فعال کیک‌استارتر این ناشر</h2>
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
          <Layers className="w-5 h-5 text-purple-600 dark:text-purple-400" />
          <h2 className="text-lg font-bold text-[var(--cs-text)]">بازی‌های منتشر شده و موجود در انبار ({games.length})</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {games.map((game) => (
            <GameCard
              key={game.id}
              game={game}
              onSelect={onSelectGame}
              onAddToCart={onAddToCart}
            />
          ))}
        </div>
      </div>

    </div>
  );
};
