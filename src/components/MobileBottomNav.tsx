import React from 'react';
import {
  Dices,
  Flame,
  User as UserIcon,
  Store,
  Building2
} from 'lucide-react';
import { User } from '../types';

interface MobileBottomNavProps {
  activeTab: 'home' | 'kickstarter' | 'shop' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile' | 'music';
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
    { id: 'home',      label: 'خانه',       icon: Dices,      action: () => onNavigate('home'),        activeColor: 'text-lime-400' },
    { id: 'kickstarter',label: 'پیش‌خرید',   icon: Flame,      action: () => onNavigate('kickstarter'), activeColor: 'text-amber-400', badge: 'داغ' },
    { id: 'profile',   label: 'پنل کاربری',  icon: UserIcon,   action: () => onNavigate('profile'),   activeColor: 'text-lime-400', isCenter: true },
    { id: 'shop',      label: 'فروشگاه',     icon: Store,      action: () => onNavigate('shop'),      activeColor: 'text-sky-400' },
    { id: 'vendors',   label: 'ناشران',      icon: Building2,   action: () => onNavigate('vendors'),   activeColor: 'text-emerald-400' }
  ];

  return (
    <nav
      aria-label="Mobile Navigation Bar"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--cs-surface-deep)]/95 backdrop-blur-xl border-t border-white/10 px-2 py-1.5 shadow-[0_-10px_25px_rgba(0,0,0,0.6)]"
    >
      <div className="max-w-md mx-auto grid grid-cols-5 gap-1 items-center">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;

          if (item.isCenter) {
            return (
              <button
                key={item.id}
                id={`mobile-nav-${item.id}`}
                onClick={item.action}
                className="flex flex-col items-center justify-center py-1 group relative"
              >
                <div className={`w-10 h-10 -mt-4 rounded-2xl flex items-center justify-center transition-all shadow-lg ${
                  isActive
                    ? 'bg-gradient-to-tr from-lime-600 to-green-400 text-black shadow-lime-900/60 scale-105'
                    : 'bg-[var(--cs-surface-raised)] text-lime-400 border border-lime-500/30'
                }`}>
                  <Icon className="w-5 h-5 stroke-[2.4]" />
                </div>
                <span className={`text-[10px] font-bold mt-1 tracking-tight ${
                  isActive ? 'text-lime-400 font-black' : 'text-gray-400'
                }`}>
                  {item.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.id}
              id={`mobile-nav-${item.id}`}
              onClick={item.action}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl transition-all relative ${
                isActive ? `${item.activeColor} font-bold` : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              <div className="relative">
                <Icon className={`w-5 h-5 transition-transform ${isActive ? 'scale-110 stroke-[2.4]' : 'stroke-[1.8]'}`} />
                {item.badge && (
                  <span className="w-1.5 h-1.5 rounded-full bg-lime-500 absolute -top-0.5 -right-0.5 animate-pulse" />
                )}
              </div>
              <span className={`text-[10px] mt-1 tracking-tight ${
                isActive ? `font-black ${item.activeColor}` : 'text-gray-400'
              }`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
