import React, { useState } from 'react';
import {
  Dices,
  Flame,
  Store,
  Building2,
  Search,
  User as UserIcon,
  ShoppingBag,
  Music,
  ShieldCheck,
  Wallet,
  Menu,
  X
} from 'lucide-react';
import { User } from '../types';
import { formatToman } from '../lib/utils';

interface NavbarProps {
  activeTab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile' | 'music';
  setActiveTab?: (tab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile' | 'music') => void;
  onNavigate?: (tab: any) => void;
  cartCount: number;
  openCart?: () => void;
  onOpenCart?: () => void;
  user: User;
  searchQuery?: string;
  setSearchQuery?: (query: string) => void;
  onSelectGame?: (gameId: string) => void;
  onSelectCampaign?: (campaignId: string) => void;
}

/** Shared pill styles — one consistent nav language instead of a rainbow */
const NAV_BASE = 'px-3.5 py-2 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-1.5 select-none';
const NAV_IDLE = 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-high)]';
const NAV_ACTIVE = 'bg-[var(--cs-surface-high)] text-[var(--cs-text)] shadow-sm ring-1 ring-[var(--cs-border-medium)]';

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onNavigate,
  cartCount,
  openCart,
  onOpenCart,
  user,
  searchQuery = '',
  setSearchQuery,
  onSelectGame,
  onSelectCampaign
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);

  const handleTabChange = (tab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile' | 'music') => {
    if (setActiveTab) {
      setActiveTab(tab);
    }
    if (onNavigate) {
      onNavigate(tab);
    }
  };

  const handleOpenCart = () => {
    if (openCart) openCart();
    if (onOpenCart) onOpenCart();
  };

  const walletBalance = user.wallet?.balanceToman || 0;

  return (
    <header className="sticky top-0 z-40 bg-[var(--cs-header)] backdrop-blur-md border-b border-[var(--cs-border-subtle)] shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-2 sm:gap-4 min-w-0">

          {/* Logo & Brand */}
          <div
            id="brand-logo-btn"
            onClick={() => { handleTabChange('home'); setMobileMenuOpen(false); }}
            className="flex items-center gap-2.5 cursor-pointer group shrink-0 min-w-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-lime-600 to-green-400 flex items-center justify-center shadow-md shadow-lime-950/20 group-hover:scale-105 group-hover:rotate-3 transition-transform duration-300 shrink-0">
              <Dices className="w-5 h-5 text-[color:var(--cs-white)] stroke-[2.5]" />
            </div>
            <div className="leading-none">
              <span className="text-lg sm:text-xl font-black tracking-tighter text-lime-500">
                ONITO<span className="text-[var(--cs-text)]">STORE</span>
              </span>
              <div className="hidden sm:block text-[10px] text-[var(--cs-text-muted)] font-medium mt-0.5">فروشگاه و پیش‌خرید بردگیم</div>
            </div>
          </div>

          {/* Desktop Navigation Links: EXACTLY 5 ITEMS as requested */}
          <nav className="hidden lg:flex items-center gap-1 bg-[var(--cs-surface-high)]/60 p-1 rounded-2xl">
            {/* 1. خانه */}
            <button
              id="nav-home-tab"
              onClick={() => handleTabChange('home')}
              className={`${NAV_BASE} ${activeTab === 'home' ? NAV_ACTIVE : NAV_IDLE}`}
            >
              <Dices className="w-4 h-4" />
              <span>خانه</span>
            </button>

            {/* 2. پیش‌خرید */}
            <button
              id="nav-kickstarter-tab"
              onClick={() => handleTabChange('kickstarter')}
              className={`${NAV_BASE} ${activeTab === 'kickstarter' ? NAV_ACTIVE : NAV_IDLE} relative`}
            >
              <Flame className="w-4 h-4 text-amber-500" />
              <span>پیش‌خرید</span>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping absolute -top-0.5 -left-0.5"></span>
            </button>

            {/* 3. فروشگاه */}
            <button
              id="nav-shop-tab"
              onClick={() => handleTabChange('shop')}
              className={`${NAV_BASE} ${activeTab === 'shop' || activeTab === 'games' ? NAV_ACTIVE : NAV_IDLE}`}
            >
              <Store className="w-4 h-4" />
              <span>فروشگاه</span>
            </button>

            {/* 4. ناشران */}
            <button
              id="nav-vendors-tab"
              onClick={() => handleTabChange('vendors')}
              className={`${NAV_BASE} ${activeTab === 'vendors' ? NAV_ACTIVE : NAV_IDLE}`}
            >
              <Building2 className="w-4 h-4" />
              <span>ناشران</span>
            </button>

            {/* 5. پنل کاربری — filled CTA */}
            <button
              id="nav-profile-tab"
              onClick={() => handleTabChange('profile')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-1.5 bg-lime-600 hover:bg-lime-500 text-[color:var(--cs-white)] shadow-sm shadow-lime-950/20`}
            >
              <UserIcon className="w-4 h-4" />
              <span>پنل کاربری</span>
            </button>
          </nav>

          {/* Search Box */}
          <div className="hidden md:flex items-center flex-1 max-w-xs relative">
            <Search className="w-3.5 h-3.5 text-[var(--cs-text-muted)] absolute right-3.5 pointer-events-none" />
            <input
              id="header-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery && setSearchQuery(e.target.value)}
              placeholder="جستجوی بردگیم، ناشر، کمپین..."
              className="w-full bg-[var(--cs-surface-high)]/70 text-[var(--cs-text)] text-xs rounded-full pr-9 pl-8 py-2 border border-transparent focus:outline-none focus:bg-[var(--cs-surface)] focus:border-lime-500/50 focus:ring-2 focus:ring-lime-500/20 transition-all placeholder:text-[var(--cs-text-muted)]"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery && setSearchQuery('')}
                className="absolute left-3 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Action Buttons: Cart & User Panel Button */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">

            {/* Cart Button */}
            <button
              id="header-cart-btn"
              onClick={handleOpenCart}
              className="relative p-2 sm:p-2.5 rounded-xl bg-[var(--cs-surface-high)]/70 hover:bg-[var(--cs-surface-high)] border border-transparent hover:border-[var(--cs-border-medium)] text-[var(--cs-text-secondary)] hover:text-lime-500 transition-all flex items-center justify-center group shrink-0"
              title="سبد خرید"
            >
              <ShoppingBag className="w-4 h-4" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -left-1.5 bg-lime-600 text-[color:var(--cs-white)] text-[10px] font-black w-4.5 h-4.5 min-w-[18px] h-[18px] rounded-full flex items-center justify-center shadow-md shadow-lime-950/30 px-1">
                  {cartCount}
                </span>
              )}
            </button>

            {/* User Profile / SSO Info Dropdown */}
            <div className="relative">
              <button
                id="header-user-btn"
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex items-center gap-2 bg-[var(--cs-surface-high)]/70 hover:bg-[var(--cs-surface-high)] border border-transparent hover:border-[var(--cs-border-medium)] pl-1.5 pr-2.5 sm:pl-2 sm:pr-3 py-1.5 rounded-full text-xs text-[var(--cs-text-secondary)] transition-all shrink-0"
              >
                <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-lime-600 to-green-400 text-[color:var(--cs-white)] flex items-center justify-center font-bold text-[11px] shadow-sm">
                  {user.displayName.charAt(0)}
                </div>
                <div className="hidden sm:flex flex-col text-right leading-tight">
                  <span className="font-bold text-[var(--cs-text)] text-xs max-w-24 truncate">
                    {user.displayName}
                  </span>
                  <span className="text-[10px] text-emerald-500 font-medium tabular-nums">
                    {formatToman(walletBalance)}
                  </span>
                </div>
              </button>

              {userDropdownOpen && (
                <div className="absolute left-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] bg-[var(--cs-surface)] border border-[var(--cs-border-medium)] rounded-2xl p-4 shadow-xl z-50 animate-in fade-in slide-in-from-top-2">
                  <div className="flex items-center gap-3 pb-3 border-b border-[var(--cs-border-subtle)]">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-lime-600 to-green-400 text-[color:var(--cs-white)] flex items-center justify-center font-black text-sm shadow-md">
                      {user.displayName.charAt(0)}
                    </div>
                    <div className="overflow-hidden">
                      <p className="text-sm font-bold text-[var(--cs-text)] truncate">{user.displayName}</p>
                      <p className="text-xs text-[var(--cs-text-muted)] truncate tabular-nums" dir="ltr">{user.phone}</p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-[var(--cs-text-muted)] bg-[var(--cs-surface-high)] p-2.5 rounded-xl">
                      <span className="flex items-center gap-1.5"><Wallet className="w-3.5 h-3.5" /> موجودی کیف پول</span>
                      <span className="text-emerald-500 font-bold tabular-nums">{formatToman(walletBalance)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[var(--cs-text-muted)] bg-[var(--cs-surface-high)] p-2.5 rounded-xl">
                      <span>شناسه کاربر</span>
                      <span className="text-lime-500 font-bold tabular-nums">#{user.id.slice(-6)}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[var(--cs-border-subtle)] flex flex-col gap-2">
                    <button
                      onClick={() => { handleTabChange('profile'); setUserDropdownOpen(false); }}
                      className="w-full text-right px-3 py-2.5 rounded-xl bg-lime-600 hover:bg-lime-500 text-xs font-bold text-[color:var(--cs-white)] shadow-sm transition-colors flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <UserIcon className="w-3.5 h-3.5" />
                        <span>پنل کاربری</span>
                      </span>
                      <span className="text-[10px] opacity-80">سفارشات، اقساط، کیف پول ←</span>
                    </button>
                    <button
                      onClick={() => { handleTabChange('admin'); setUserDropdownOpen(false); }}
                      className="w-full text-right px-3 py-2.5 rounded-xl bg-[var(--cs-surface-high)] hover:bg-emerald-500/10 text-xs font-semibold text-emerald-600 border border-[var(--cs-border-subtle)] transition-colors"
                    >
                      🛡️ پنل ادمین تایید فیش‌ها
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Menu Toggle */}
            <button
              id="header-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl bg-[var(--cs-surface-high)]/70 border border-transparent text-[var(--cs-text-secondary)]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden py-4 border-t border-[var(--cs-border-subtle)] space-y-2 animate-in fade-in">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery && setSearchQuery(e.target.value)}
              placeholder="جستجوی بازی یا کمپین..."
              className="w-full bg-[var(--cs-surface-high)]/70 text-[var(--cs-text)] text-xs rounded-full px-4 py-2.5 border border-transparent focus:outline-none focus:border-lime-500/50 mb-3"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => { handleTabChange('home'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-1.5 ${activeTab === 'home' ? 'bg-lime-600 text-[color:var(--cs-white)] shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                <Dices className="w-4 h-4" />
                <span>خانه</span>
              </button>
              <button
                onClick={() => { handleTabChange('kickstarter'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-1.5 ${activeTab === 'kickstarter' ? 'bg-amber-500 text-black shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                <Flame className="w-4 h-4" />
                <span>پیش‌خرید</span>
              </button>
              <button
                onClick={() => { handleTabChange('shop'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-1.5 ${activeTab === 'shop' || activeTab === 'games' ? 'bg-lime-600 text-[color:var(--cs-white)] shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                <Store className="w-4 h-4" />
                <span>فروشگاه</span>
              </button>
              <button
                onClick={() => { handleTabChange('vendors'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-1.5 ${activeTab === 'vendors' ? 'bg-lime-600 text-[color:var(--cs-white)] shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                <Building2 className="w-4 h-4" />
                <span>ناشران</span>
              </button>
              <button
                onClick={() => { handleTabChange('profile'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center col-span-2 flex items-center justify-center gap-1.5 ${activeTab === 'profile' ? 'bg-lime-600 text-[color:var(--cs-white)] shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                <UserIcon className="w-4 h-4" />
                <span>پنل کاربری (سفارشات، اقساط، کیف پول)</span>
              </button>
            </div>
          </div>
        )}

      </div>
    </header>
  );
};
