import React, { useState } from 'react';
import {
  Dices,
  Flame,
  Store,
  Building2,
  Search,
  User as UserIcon,
  Sparkles,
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
    <header className="sticky top-0 z-40 bg-[var(--cs-surface)]/95 backdrop-blur-md border-b border-white/5 shadow-2xl">
      {/* Top Notification Bar */}
      <div className="bg-gradient-to-r from-lime-600 via-green-500 to-lime-600 text-black px-3 sm:px-4 py-1.5 text-xs font-bold flex items-center justify-center gap-2 text-center leading-relaxed">
        <Sparkles className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: '4s' }} />
        <span className="min-w-0">کمپین پیش‌خرید بازی‌های «بلاد ریج» و «افسانه تهماسب» فعال است! پرداخت اقساطی ۳ مرحله‌ای</span>
        <span className="hidden md:inline-block bg-[var(--cs-canvas)] text-lime-400 px-2 py-0.5 rounded-full text-[10px] font-black mr-2">
          تخفیف تا ۳۵٪
        </span>
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-2 sm:gap-4 min-w-0">

          {/* Logo & Brand */}
          <div
            id="brand-logo-btn"
            onClick={() => { handleTabChange('home'); setMobileMenuOpen(false); }}
            className="flex items-center gap-2 sm:gap-3 cursor-pointer group shrink-0 min-w-0"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-lime-600 to-green-400 flex items-center justify-center shadow-lg shadow-lime-950 group-hover:scale-105 transition-transform duration-200 shrink-0">
              <Dices className="w-5 h-5 text-black stroke-[2.5]" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="text-lg sm:text-xl font-black tracking-tighter text-lime-500">
                  ONITO<span className="text-white">STORE</span>
                </span>
                <span className="hidden sm:inline-flex text-xs font-bold text-lime-400 bg-lime-500/10 px-1.5 py-0.5 rounded border border-lime-500/20">
                  کیک‌استارتر
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Navigation Links: EXACTLY 5 ITEMS as requested */}
          <nav className="hidden lg:flex items-center gap-1.5">
            {/* 1. خانه */}
            <button
              id="nav-home-tab"
              onClick={() => handleTabChange('home')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-1.5 ${
                activeTab === 'home'
                  ? 'bg-lime-500/15 text-lime-400 border border-lime-500/30 shadow-sm'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Dices className="w-4 h-4" />
              <span>خانه</span>
            </button>

            {/* 2. پیش‌خرید */}
            <button
              id="nav-kickstarter-tab"
              onClick={() => handleTabChange('kickstarter')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-1.5 relative ${
                activeTab === 'kickstarter'
                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30 shadow-sm'
                  : 'text-gray-400 hover:text-amber-400 hover:bg-white/5'
              }`}
            >
              <Flame className="w-4 h-4 text-amber-500 animate-pulse" />
              <span>پیش‌خرید</span>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping absolute -top-0.5 -right-0.5"></span>
            </button>

            {/* 3. پنل کاربری */}
            <button
              id="nav-profile-tab"
              onClick={() => handleTabChange('profile')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-1.5 ${
                activeTab === 'profile'
                  ? 'bg-gradient-to-r from-lime-600 to-green-500 text-black shadow-md shadow-lime-950/50'
                  : 'text-lime-400 hover:text-white hover:bg-white/5 bg-lime-500/5 border border-lime-500/20'
              }`}
            >
              <UserIcon className="w-4 h-4" />
              <span>پنل کاربری</span>
            </button>

            {/* 4. فروشگاه */}
            <button
              id="nav-shop-tab"
              onClick={() => handleTabChange('shop')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-1.5 ${
                activeTab === 'shop' || activeTab === 'games'
                  ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30 shadow-sm'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Store className="w-4 h-4" />
              <span>فروشگاه</span>
              <span className="text-[10px] bg-emerald-500/20 text-emerald-400 px-1.5 py-0.2 rounded font-mono">موجود</span>
            </button>

            {/* 5. ناشران */}
            <button
              id="nav-vendors-tab"
              onClick={() => handleTabChange('vendors')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-1.5 ${
                activeTab === 'vendors'
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>ناشران</span>
            </button>
          </nav>

          {/* Search Box */}
          <div className="hidden md:flex items-center flex-1 max-w-xs relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute right-3.5 pointer-events-none" />
            <input
              id="header-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery && setSearchQuery(e.target.value)}
              placeholder="جستجوی بردگیم، ناشر، کمپین..."
              className="w-full bg-[var(--cs-surface-raised)] text-gray-100 text-xs rounded-full pr-9 pl-4 py-2 border border-white/10 focus:outline-none focus:border-lime-500/50 focus:ring-1 focus:ring-lime-500/30 transition-colors placeholder:text-gray-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery && setSearchQuery('')}
                className="absolute left-3 text-gray-500 hover:text-gray-300 text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Action Buttons: Cart & User Panel Button */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">

            {/* User Profile Direct Button */}
            <button
              id="nav-profile-tab"
              onClick={() => handleTabChange('profile')}
              className={`hidden sm:flex px-3.5 py-2 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 items-center gap-2 ${
                activeTab === 'profile'
                  ? 'bg-gradient-to-r from-lime-600 to-green-500 text-black shadow-md shadow-lime-950/50'
                  : 'bg-[var(--cs-surface-raised)] text-lime-400 hover:text-white hover:bg-white/10 border border-lime-500/30'
              }`}
            >
              <UserIcon className="w-4 h-4" />
              <span className="hidden sm:inline">پنل کاربری</span>
            </button>

            {/* Cart Button */}
            <button
              id="header-cart-btn"
              onClick={handleOpenCart}
              className="relative p-2 sm:p-2.5 rounded-xl bg-[var(--cs-surface-raised)] hover:bg-white/10 border border-white/10 text-gray-300 hover:text-lime-400 transition-colors flex items-center justify-center group shadow-sm shrink-0"
              title="سبد خرید"
            >
              <ShoppingBag className="w-4 h-4 text-gray-300 group-hover:text-lime-400 transition-colors" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -left-1.5 bg-lime-600 text-white text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center shadow-lg shadow-lime-950">
                  {cartCount}
                </span>
              )}
            </button>

            {/* User Profile / SSO Info Dropdown */}
            <div className="relative">
              <button
                id="header-user-btn"
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex items-center gap-1.5 sm:gap-2 bg-[var(--cs-surface-raised)] hover:bg-white/10 border border-white/10 px-1.5 sm:px-2.5 py-1.5 rounded-full text-xs text-gray-300 transition-colors shrink-0"
              >
                <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-lime-600 to-green-400 text-black flex items-center justify-center font-bold text-[11px]">
                  {user.displayName.charAt(0)}
                </div>
                <div className="hidden sm:flex flex-col text-right">
                  <span className="font-medium text-gray-200 text-xs">
                    {user.displayName}
                  </span>
                  <span className="text-[10px] text-emerald-400 font-mono">
                    {formatToman(walletBalance)}
                  </span>
                </div>
              </button>

              {userDropdownOpen && (
                <div className="absolute left-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] bg-[var(--cs-surface)] border border-white/10 rounded-2xl p-4 shadow-2xl z-50 animate-in fade-in slide-in-from-top-2">
                  <div className="flex items-center gap-3 pb-3 border-b border-white/5">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-lime-600 to-green-400 text-black flex items-center justify-center font-black text-sm shadow-md">
                      {user.displayName.charAt(0)}
                    </div>
                    <div className="overflow-hidden">
                      <p className="text-sm font-bold text-white truncate">{user.displayName}</p>
                      <p className="text-xs text-gray-400 truncate font-mono">{user.phone}</p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-gray-400 bg-[var(--cs-surface-raised)] p-2 rounded-xl border border-white/5">
                      <span>موجودی کیف پول:</span>
                      <span className="text-emerald-400 font-mono font-bold">{formatToman(walletBalance)}</span>
                    </div>
                    <div className="flex items-center justify-between text-gray-400 bg-[var(--cs-surface-raised)] p-2 rounded-xl border border-white/5">
                      <span>شناسه کاربر:</span>
                      <span className="text-lime-400 font-mono font-bold">#{user.wordpressUserId}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-white/5 flex flex-col gap-2">
                    <button
                      onClick={() => { handleTabChange('profile'); setUserDropdownOpen(false); }}
                      className="w-full text-right px-3 py-2 rounded-xl bg-lime-600 hover:bg-lime-500 text-xs font-bold text-black shadow-md transition-colors flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <UserIcon className="w-3.5 h-3.5" />
                        <span>پنل کاربری</span>
                      </span>
                      <span className="text-[10px]">سفارشات، اقساط، کیف پول ←</span>
                    </button>
                    <button
                      onClick={() => { handleTabChange('admin'); setUserDropdownOpen(false); }}
                      className="w-full text-right px-3 py-2 rounded-xl bg-[var(--cs-surface-raised)] hover:bg-emerald-500/20 text-xs font-semibold text-emerald-400 border border-emerald-500/20 transition-colors"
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
              className="lg:hidden p-2 rounded-xl bg-[var(--cs-surface-raised)] border border-white/10 text-gray-300"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden py-4 border-t border-white/5 space-y-2 animate-in fade-in">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery && setSearchQuery(e.target.value)}
              placeholder="جستجوی بازی یا کمپین..."
              className="w-full bg-[var(--cs-surface-raised)] text-gray-100 text-xs rounded-full px-4 py-2 border border-white/10 mb-3"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => { handleTabChange('home'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-1.5 ${activeTab === 'home' ? 'bg-lime-600 text-white shadow-md' : 'bg-[var(--cs-surface-raised)] text-gray-300'}`}
              >
                <span>🏠</span>
                <span>خانه</span>
              </button>
              <button
                onClick={() => { handleTabChange('kickstarter'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-1.5 ${activeTab === 'kickstarter' ? 'bg-amber-500 text-black shadow-md' : 'bg-[var(--cs-surface-raised)] text-amber-400'}`}
              >
                <span>🔥</span>
                <span>پیش‌خرید</span>
              </button>
              <button
                onClick={() => { handleTabChange('profile'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center col-span-2 flex items-center justify-center gap-1.5 ${activeTab === 'profile' ? 'bg-gradient-to-r from-lime-600 to-green-500 text-black shadow-md' : 'bg-lime-500/15 border border-lime-500/30 text-lime-400'}`}
              >
                <UserIcon className="w-4 h-4" />
                <span>پنل کاربری (سفارشات، اقساط، کیف پول)</span>
              </button>
              <button
                onClick={() => { handleTabChange('shop'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-1.5 ${activeTab === 'shop' || activeTab === 'games' ? 'bg-sky-500 text-black shadow-md' : 'bg-[var(--cs-surface-raised)] text-gray-300'}`}
              >
                <span>🛍️</span>
                <span>فروشگاه</span>
              </button>
              <button
                onClick={() => { handleTabChange('vendors'); setMobileMenuOpen(false); }}
                className={`p-3 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-1.5 ${activeTab === 'vendors' ? 'bg-emerald-500 text-black shadow-md' : 'bg-[var(--cs-surface-raised)] text-gray-300'}`}
              >
                <span>🏢</span>
                <span>ناشران</span>
              </button>
            </div>
          </div>
        )}

      </div>
    </header>
  );
};

