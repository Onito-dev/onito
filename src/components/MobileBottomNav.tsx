'use client';

import { StoreLink } from './StoreLink';
import { catalogPath, navPath } from '../lib/storefront-paths';
import React from 'react';
import {
  Dices,
  Flame,
  User as UserIcon,
  Store,
  Building2,
  Sparkles
} from 'lucide-react';
import { User } from '../types';

interface MobileBottomNavProps {
  activeTab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile';
  onNavigate: (tab: any) => void;
  user: User;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onNavigate,
  user
}) => {
  const currentTab = (activeTab === 'games' ? 'shop' : activeTab);

  const navItems = [
    { id: 'home',        label: 'خانه',       icon: Dices },
    { id: 'kickstarter', label: 'پیش‌خرید',   icon: Flame,      badge: 'داغ' },
    { id: 'shop',        label: 'فروشگاه',     icon: Store,      isCenter: true },
    { id: 'vendors',     label: 'ناشران',      icon: Building2 },
    { id: 'profile',     label: 'پروفایل',     icon: UserIcon }
  ];

  return (
    <nav
      aria-label="Mobile Navigation Bar"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--cs-header)]/95 backdrop-blur-2xl border-t border-[var(--cs-border-subtle)] px-3 pt-1.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.08)] dark:shadow-[0_-10px_35px_rgba(0,0,0,0.5)] transition-colors"
    >
      <div className="max-w-md mx-auto grid grid-cols-5 gap-1 items-center">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;

          if (item.isCenter) {
            return (
              <StoreLink href={navPath(item.id)}
                key={item.id}
                id={`mobile-nav-${item.id}`}
                onSelect={() => onNavigate(item.id)}
                className="flex flex-col items-center justify-center -mt-5 group relative focus:outline-none"
              >
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-300 shadow-lg ${
                  isActive
                    ? 'bg-gradient-to-tr from-violet-600 via-purple-600 to-fuchsia-500 text-white shadow-purple-600/40 scale-105 ring-4 ring-[var(--cs-canvas)]'
                    : 'bg-[var(--cs-surface)] text-purple-600 dark:text-purple-400 border border-purple-500/30 hover:border-purple-500/60 shadow-md shadow-purple-500/10'
                }`}>
                  <Icon className="w-5 h-5 stroke-[2.2]" />
                </div>
                <span className={`text-[10px] mt-1 tracking-tight transition-colors ${
                  isActive ? 'text-purple-600 dark:text-purple-400 font-black' : 'text-[var(--cs-text-muted)]'
                }`}>
                  {item.label}
                </span>
              </StoreLink>
            );
          }

          return (
            <StoreLink href={navPath(item.id)}
              key={item.id}
              id={`mobile-nav-${item.id}`}
              onSelect={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center py-1 rounded-xl transition-all relative ${
                isActive ? 'text-purple-600 dark:text-purple-400 font-bold' : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
              }`}
            >
              <div className="relative">
                <Icon className={`w-5 h-5 transition-transform duration-200 ${isActive ? 'scale-110 stroke-[2.4]' : 'stroke-[1.8]'}`} />
                {item.badge && (
                  <span className="w-2 h-2 rounded-full bg-purple-600 dark:bg-purple-400 absolute -top-0.5 -right-0.5 animate-pulse" />
                )}
              </div>
              <span className={`text-[10px] mt-1 tracking-tight transition-colors ${
                isActive ? 'font-black text-purple-600 dark:text-purple-400' : 'text-[var(--cs-text-muted)]'
              }`}>
                {item.label}
              </span>
              {isActive && (
                <span className="w-1 h-1 rounded-full bg-purple-600 dark:bg-purple-400 mt-0.5" />
              )}
            </StoreLink>
          );
        })}
      </div>
    </nav>
  );
};
