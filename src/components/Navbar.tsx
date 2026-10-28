'use client';

import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
import React, { useState } from 'react';
import {
  Dices,
  Flame,
  Store,
  Building2,
  Search,
  User as UserIcon,
  LogIn,
  ShoppingBag,
  Wallet,
  Menu,
  X,
  Sun,
  Moon,
  Paintbrush
} from 'lucide-react';
import { User } from '../types';
import { formatToman } from '../lib/utils';
import { useTheme } from '../context/ThemeContext';

interface NavbarProps {
  activeTab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile';
  setActiveTab?: (tab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile') => void;
  onNavigate?: (tab: any) => void;
  cartCount: number;
  openCart?: () => void;
  onOpenCart?: () => void;
  user: User;
  /** Drives the signed-out CTA. Never render a guest identity in its place. */
  isAuthenticated?: boolean;
  searchQuery?: string;
  setSearchQuery?: (query: string) => void;
  onSelectGame?: (gameId: string) => void;
  onSelectCampaign?: (campaignId: string) => void;
}

const NAV_BASE = 'px-3.5 py-2 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-1.5 select-none';
const NAV_IDLE = 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-high)]';
// NOTE: deliberately NOT bg-purple-*/bg-violet-* — `app/globals.css` forces
// white text on any button whose class contains a purple background, which
// made the active tab's label invisible on the light theme's pale tint.
const NAV_ACTIVE = 'bg-[var(--cs-surface-high)] text-purple-700 dark:text-purple-300 ring-1 ring-purple-500/30 shadow-sm font-black';

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onNavigate,
  cartCount,
  openCart,
  onOpenCart,
  user,
  isAuthenticated = false,
  searchQuery = '',
  setSearchQuery,
  onSelectGame,
  onSelectCampaign
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const { mode, toggleMode, setIsThemePickerOpen } = useTheme();

  const handleTabChange = (tab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile') => {
    if (setActiveTab) setActiveTab(tab);
    if (onNavigate) onNavigate(tab);
    setMobileMenuOpen(false);
  };

  const handleOpenCart = () => {
    if (openCart) openCart();
    if (onOpenCart) onOpenCart();
  };

  const walletBalance = user.wallet?.balanceToman || 0;

  return (
    <header className="sticky top-0 z-40 bg-[var(--cs-header)] backdrop-blur-xl border-b border-[var(--cs-border-subtle)] shadow-sm transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-2 sm:gap-4 min-w-0">

          {/* Logo & Brand Identity */}
          <StoreLink href={navPath('home')}
            id="brand-logo-btn"
            onSelect={() => handleTabChange('home')}
            className="block flex items-center gap-2 sm:gap-2.5 cursor-pointer group shrink-0 select-none"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-tr from-violet-600 via-purple-600 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-purple-500/25 group-hover:scale-105 group-hover:rotate-3 transition-transform duration-300 shrink-0">
              <Dices className="w-5 h-5 text-white stroke-[2.5]" />
            </div>
            <div className="leading-none">
              <div className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-1">
                <span className="bg-gradient-to-r from-violet-600 to-purple-500 bg-clip-text text-transparent">ONITO</span>
                <span className="text-[var(--cs-text)]">STORE</span>
              </div>
              <div className="hidden sm:block text-[10px] text-[var(--cs-text-muted)] font-medium mt-0.5">
                کیک‌استارتر و فروشگاه تخصصی بردگیم
              </div>
            </div>
          </StoreLink>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1 bg-[var(--cs-surface-high)]/70 border border-[var(--cs-border-subtle)] p-1 rounded-2xl">
            <StoreLink href={navPath('home')}
              id="nav-home-tab"
              onSelect={() => handleTabChange('home')}
              className={`${NAV_BASE} ${activeTab === 'home' ? NAV_ACTIVE : NAV_IDLE}`}
            >
              <Dices className="w-4 h-4" />
              <span>خانه</span>
            </StoreLink>

            <StoreLink href={navPath('kickstarter')}
              id="nav-kickstarter-tab"
              onSelect={() => handleTabChange('kickstarter')}
              className={`${NAV_BASE} ${activeTab === 'kickstarter' ? NAV_ACTIVE : NAV_IDLE} relative`}
            >
              <Flame className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>پیش‌خرید</span>
              <span className="w-2 h-2 rounded-full bg-purple-600 dark:bg-purple-400 animate-ping absolute -top-0.5 -left-0.5" />
            </StoreLink>

            <StoreLink href={navPath('shop')}
              id="nav-shop-tab"
              onSelect={() => handleTabChange('shop')}
              className={`${NAV_BASE} ${activeTab === 'shop' || activeTab === 'games' ? NAV_ACTIVE : NAV_IDLE}`}
            >
              <Store className="w-4 h-4" />
              <span>فروشگاه</span>
            </StoreLink>

            <StoreLink href={navPath('vendors')}
              id="nav-vendors-tab"
              onSelect={() => handleTabChange('vendors')}
              className={`${NAV_BASE} ${activeTab === 'vendors' ? NAV_ACTIVE : NAV_IDLE}`}
            >
              <Building2 className="w-4 h-4" />
              <span>ناشران</span>
            </StoreLink>

            <StoreLink href={navPath('profile')}
              id="nav-profile-tab"
              onSelect={() => handleTabChange('profile')}
              className="px-3.5 py-2 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-1.5 bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white shadow-md shadow-purple-900/20"
            >
              <UserIcon className="w-4 h-4" />
              <span>پنل کاربری</span>
            </StoreLink>
          </nav>

          {/* Desktop Search Bar */}
          <div className="hidden md:flex items-center flex-1 max-w-xs relative">
            <Search className="w-3.5 h-3.5 text-[var(--cs-text-muted)] absolute right-3.5 pointer-events-none" />
            <input
              id="header-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery && setSearchQuery(e.target.value)}
              placeholder="جستجوی بردگیم، ناشر، کمپین..."
              className="w-full bg-[var(--cs-surface-high)]/70 text-[var(--cs-text)] text-xs rounded-full pr-9 pl-8 py-2 border border-[var(--cs-border-subtle)] focus:outline-none focus:bg-[var(--cs-surface)] focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 transition-all placeholder:text-[var(--cs-text-muted)]"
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

          {/* Action Buttons: Theme Toggle, Search Toggle (Mobile), Cart & User */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">

            {/* Mobile Search Button Toggle — 44×44 minimum touch target */}
            <button
              onClick={() => setMobileSearchOpen(!mobileSearchOpen)}
              className="md:hidden p-2.5 min-w-11 min-h-11 flex items-center justify-center rounded-xl bg-[var(--cs-surface-high)]/70 hover:bg-[var(--cs-surface-high)] border border-[var(--cs-border-subtle)] text-[var(--cs-text-secondary)] hover:text-purple-600 transition-colors"
              title="جستجو"
              aria-label="جستجو"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Direct Light / Dark Mode Toggle */}
            <button
              id="theme-mode-toggle-btn"
              onClick={toggleMode}
              className="p-2.5 min-w-11 min-h-11 rounded-xl bg-[var(--cs-surface-high)]/80 hover:bg-[var(--cs-surface-high)] border border-[var(--cs-border-subtle)] text-[var(--cs-text-secondary)] hover:text-purple-600 hover:border-purple-500/30 transition-all flex items-center justify-center group"
              title={mode === 'dark' ? 'تغییر به تم روشن' : 'تغییر به تم تاریک'}
              aria-label="تغییر تم"
            >
              {mode === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-600 dark:text-amber-400 group-hover:rotate-45 transition-transform duration-300" />
              ) : (
                <Moon className="w-4 h-4 text-purple-600 group-hover:-rotate-12 transition-transform duration-300" />
              )}
            </button>

            {/* Cart Button with Purple Notification Badge */}
            <button
              id="header-cart-btn"
              onClick={handleOpenCart}
              className="relative p-2.5 min-w-11 min-h-11 rounded-xl bg-[var(--cs-surface-high)]/80 hover:bg-[var(--cs-surface-high)] border border-[var(--cs-border-subtle)] hover:border-purple-500/30 text-[var(--cs-text-secondary)] hover:text-purple-600 transition-all flex items-center justify-center group shrink-0"
              title="سبد خرید"
              aria-label="سبد خرید"
            >
              <ShoppingBag className="w-4 h-4 group-hover:scale-110 transition-transform" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -left-1.5 bg-gradient-to-tr from-violet-600 to-purple-600 text-white text-[10px] font-black min-w-[18px] h-[18px] rounded-full flex items-center justify-center shadow-md shadow-purple-900/30 px-1 animate-pulse">
                  {cartCount}
                </span>
              )}
            </button>

            {/* Signed in: avatar + dropdown. Signed out: one honest CTA — no
                invented display name, no zeroed wallet, no "#guest" id. */}
            {!isAuthenticated ? (
              <StoreLink href={navPath('profile')}
                id="header-signin-btn"
                onSelect={() => handleTabChange('profile')}
                className="hidden sm:flex items-center gap-2 min-h-11 rounded-2xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-md shadow-purple-900/20 transition-all active:scale-95 shrink-0"
              >
                <LogIn className="w-4 h-4" />
                <span className="whitespace-nowrap">ورود / ثبت‌نام</span>
              </StoreLink>
            ) : (
            /* Hidden on phones, where the same entry lives in the drawer and the
               bottom nav; it kept the header row wider than the viewport
               (measured 374px inside 361px). */
            <div className="relative hidden sm:block">
              <button
                id="header-user-btn"
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex items-center gap-2 min-h-11 bg-[var(--cs-surface-high)]/80 hover:bg-[var(--cs-surface-high)] border border-[var(--cs-border-subtle)] hover:border-purple-500/30 pl-2 pr-2 sm:pl-2.5 sm:pr-3 py-1.5 rounded-2xl text-xs text-[var(--cs-text-secondary)] transition-all shrink-0"
              >
                <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-violet-600 to-purple-500 text-white flex items-center justify-center font-bold text-[11px] shadow-sm">
                  {user.displayName.charAt(0) || 'م'}
                </div>
                <div className="hidden sm:flex flex-col text-right leading-tight">
                  <span className="font-bold text-[var(--cs-text)] text-xs max-w-24 truncate">
                    {user.displayName}
                  </span>
                  <span className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold tabular-nums">
                    {formatToman(walletBalance)}
                  </span>
                </div>
              </button>

              {userDropdownOpen && (
                <div className="absolute left-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] bg-[var(--cs-surface)] border border-[var(--cs-border-medium)] rounded-2xl p-4 shadow-xl z-50 animate-in fade-in slide-in-from-top-2">
                  <div className="flex items-center gap-3 pb-3 border-b border-[var(--cs-border-subtle)]">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-violet-600 to-purple-500 text-white flex items-center justify-center font-black text-sm shadow-md">
                      {user.displayName.charAt(0) || 'م'}
                    </div>
                    <div className="overflow-hidden">
                      <p className="text-sm font-bold text-[var(--cs-text)] truncate">{user.displayName}</p>
                      <p className="text-xs text-[var(--cs-text-muted)] truncate tabular-nums" dir="ltr">{user.phone}</p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-[var(--cs-text-muted)] bg-[var(--cs-surface-high)] p-2.5 rounded-xl">
                      <span className="flex items-center gap-1.5"><Wallet className="w-3.5 h-3.5 text-purple-600" /> موجودی کیف پول</span>
                      <span className="text-purple-600 dark:text-purple-400 font-bold tabular-nums">{formatToman(walletBalance)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[var(--cs-text-muted)] bg-[var(--cs-surface-high)] p-2.5 rounded-xl">
                      <span>شناسه کاربر</span>
                      <span className="text-purple-600 dark:text-purple-400 font-bold tabular-nums">#{user.id.slice(-6)}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[var(--cs-border-subtle)] flex flex-col gap-2">
                    <StoreLink href={navPath('profile')}
                      onSelect={() => { handleTabChange('profile'); setUserDropdownOpen(false); }}
                      className="w-full text-right px-3 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-xs font-bold text-white shadow-sm transition-all flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <UserIcon className="w-3.5 h-3.5" />
                        <span>پنل کاربری</span>
                      </span>
                      <span className="text-[10px] opacity-80">سفارشات، اقساط، کیف پول ←</span>
                    </StoreLink>
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Mobile Menu Toggle */}
            <button
              id="header-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2.5 min-w-11 min-h-11 flex items-center justify-center rounded-xl bg-[var(--cs-surface-high)]/80 border border-[var(--cs-border-subtle)] text-[var(--cs-text-secondary)]"
              aria-label="منو"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

          </div>
        </div>

        {/* Mobile Search Bar Expansion */}
        {mobileSearchOpen && (
          <div className="md:hidden py-3 border-t border-[var(--cs-border-subtle)] animate-in fade-in slide-in-from-top-1">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--cs-text-muted)] absolute right-3.5 top-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery && setSearchQuery(e.target.value)}
                placeholder="جستجوی بازی، ناشر، کمپین..."
                autoFocus
                className="w-full bg-[var(--cs-surface-high)] text-[var(--cs-text)] text-xs rounded-2xl pr-10 pl-4 py-2.5 border border-purple-500/30 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              />
            </div>
          </div>
        )}

        {/* Mobile Dropdown Menu Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden py-4 border-t border-[var(--cs-border-subtle)] space-y-2 animate-in fade-in">
            <div className="grid grid-cols-2 gap-2">
              <StoreLink href={navPath('home')}
                onSelect={() => handleTabChange('home')}
                className={`p-3 min-h-11 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-2 ${activeTab === 'home' ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                <Dices className="w-4 h-4" />
                <span>خانه</span>
              </StoreLink>
              <StoreLink href={navPath('kickstarter')}
                onSelect={() => handleTabChange('kickstarter')}
                className={`p-3 min-h-11 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-2 ${activeTab === 'kickstarter' ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                <Flame className="w-4 h-4 text-purple-400" />
                <span>پیش‌خرید</span>
              </StoreLink>
              <StoreLink href={navPath('shop')}
                onSelect={() => handleTabChange('shop')}
                className={`p-3 min-h-11 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-2 ${activeTab === 'shop' || activeTab === 'games' ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                <Store className="w-4 h-4" />
                <span>فروشگاه</span>
              </StoreLink>
              <StoreLink href={navPath('vendors')}
                onSelect={() => handleTabChange('vendors')}
                className={`p-3 min-h-11 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-2 ${activeTab === 'vendors' ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                <Building2 className="w-4 h-4" />
                <span>ناشران</span>
              </StoreLink>
              <StoreLink href={navPath('profile')}
                onSelect={() => handleTabChange('profile')}
                className={`p-3 min-h-11 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-2 ${activeTab === 'profile' ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]'}`}
              >
                {isAuthenticated ? <UserIcon className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
                <span>{isAuthenticated ? 'پنل کاربری' : 'ورود / ثبت‌نام'}</span>
              </StoreLink>
              {/* Accent palette lives here on phones; the floating FAB used to
                  cover product cards. */}
              <button
                onClick={() => { setMobileMenuOpen(false); setIsThemePickerOpen(true); }}
                className="p-3 min-h-11 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-2 bg-[var(--cs-surface-high)] text-[var(--cs-text-secondary)]"
              >
                <Paintbrush className="w-4 h-4 text-purple-500" />
                <span>تم و رنگ‌بندی</span>
              </button>
            </div>
          </div>
        )}

      </div>
    </header>
  );
};
