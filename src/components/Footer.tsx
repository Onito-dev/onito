import React from 'react';
import {
  Sparkles,
  Flame,
  Layers,
  ShieldCheck,
  CreditCard,
  Calendar,
  Building2,
  Heart,
  Store,
  ExternalLink
} from 'lucide-react';

interface FooterProps {
  onNavigate: (tab: any) => void;
  onSelectCampaign: (id: string) => void;
}

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  onSelectCampaign
}) => {
  return (
    <footer className="bg-[var(--cs-canvas)] border-t border-white/5 text-gray-400 text-xs mt-16">

      {/* Top Value Badges */}
      <div className="border-b border-white/5 bg-[var(--cs-surface)]/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">

          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/20">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <strong className="text-white text-sm block">پیش‌ثبت‌نام و تولید بردگیم</strong>
              <span className="text-[11px] text-gray-400">شروع تولید با رسیدن به حدنصاب معین</span>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-lime-500/10 text-lime-400 flex items-center justify-center shrink-0 border border-lime-500/20">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <strong className="text-white text-sm block">کارت‌به‌کارت مستقیم به ناشر</strong>
              <span className="text-[11px] text-gray-400">واریز بدون واسطه به حساب رسمی تولیدکننده</span>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/10 text-sky-400 flex items-center justify-center shrink-0 border border-sky-500/20">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <strong className="text-white text-sm block">طرح اقساط مرحله‌ای</strong>
              <span className="text-[11px] text-gray-400">پرداخت همگام با پیشرفت چاپ و تولید بازی</span>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/20">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <strong className="text-white text-sm block">فروشگاه بازی‌های آماده</strong>
              <span className="text-[11px] text-gray-400">کالاهای ۱۰۰٪ موجود در انبار با تحویل فوری</span>
            </div>
          </div>

        </div>
      </div>

      {/* Main Footer Links */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">

        {/* Brand Col */}
        <div className="space-y-4 md:col-span-1">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-lime-600 flex items-center justify-center text-white font-black shadow-lg shadow-lime-950/50">
              <Sparkles className="w-4 h-4" />
            </div>
            <span className="font-black text-lg text-white tracking-wider">ONITO STORE</span>
          </div>
          <p className="text-xs text-gray-400 leading-relaxed">
            اونیتو پلتفرم تخصصی پیش‌خرید، کراودفاندینگ و خرید بازی‌های رومیزی و بردگیم‌های اختصاصی در ایران با پایگاه داده استاندارد بین‌المللی BGG و زیرساخت یکپارچه PostgreSQL.
          </p>
        </div>

        {/* Quick Navigation */}
        <div className="space-y-3">
          <strong className="text-white text-xs block font-bold">بخش‌های اصلی پلتفرم</strong>
          <ul className="space-y-2 text-xs">
            <li>
              <button onClick={() => onNavigate('kickstarter')} className="hover:text-lime-400 transition-colors">
                کمپین‌های فعال پیش‌خرید
              </button>
            </li>
            <li>
              <button onClick={() => onNavigate('shop')} className="hover:text-lime-400 transition-colors">
                فروشگاه بازی‌های موجود در انبار
              </button>
            </li>
            <li>
              <button onClick={() => onNavigate('vendors')} className="hover:text-lime-400 transition-colors">
                فهرست ناشران و تولیدکنندگان ایرانی
              </button>
            </li>
            <li>
              <button onClick={() => onNavigate('profile')} className="hover:text-lime-400 transition-colors">
                پنل کاربری و پیگیری اقساط
              </button>
            </li>
            <li className="pt-2 border-t border-white/5 space-y-1">
              <a
                href="https://music.ontio.ir"
                target="_blank"
                rel="noopener noreferrer"
                className="text-purple-400 hover:text-purple-300 flex items-center gap-1 transition-colors"
              >
                <span>سامانه موزیک (music.ontio.ir)</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://baordgame.onito.ir"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors"
              >
                <span>مرجع بردگیم‌ها (baordgame.onito.ir)</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </li>
          </ul>
        </div>

        {/* Kickstarter Campaigns */}
        <div className="space-y-3">
          <strong className="text-white text-xs block font-bold">پروژه‌های ویژه</strong>
          <ul className="space-y-2 text-xs">
            <li>
              <button onClick={() => onSelectCampaign('cmp_blood_rage_reprint')} className="hover:text-lime-400 transition-colors flex items-center gap-1.5">
                <span>بلاد ریج (Blood Rage Deluxe)</span>
              </button>
            </li>
            <li>
              <button onClick={() => onSelectCampaign('cmp_tahmasb_legend')} className="hover:text-lime-400 transition-colors flex items-center gap-1.5">
                <span>افسانه تهماسب (دژ دیوان)</span>
              </button>
            </li>
            <li>
              <button onClick={() => onNavigate('orders')} className="hover:text-lime-400 transition-colors">
                پیگیری سفارش‌ها و آپلود فیش بانکی
              </button>
            </li>
            <li>
              <button onClick={() => onNavigate('admin')} className="hover:text-emerald-400 transition-colors text-emerald-400">
                داشبورد مدیریت و تایید فیش‌ها
              </button>
            </li>
          </ul>
        </div>

        {/* Database & SEO Notice */}
        <div className="space-y-3 bg-[var(--cs-surface)] p-4 rounded-2xl border border-sky-500/15">
          <strong className="text-white text-xs block font-bold flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-sky-400" />
            <span>یکپارچگی و سئو پیشرفته</span>
          </strong>
          <p className="text-[11px] text-gray-400 leading-relaxed">
            دارای ساختار داده‌ای Schema.org JSON-LD، اتصال دوطرفه به وب‌هوک‌های ووکامرس، پشتیبانی از متاتگ‌های داینامیک و ذخیره‌سازی ابری Firebase Firestore.
          </p>
        </div>

      </div>

      {/* Immersive System Status Bar */}
      <div className="border-t border-white/5 py-4 px-6 bg-[var(--cs-surface)] flex flex-col sm:flex-row items-center justify-between text-[11px] text-gray-400 gap-3">
        <div className="flex items-center gap-4 flex-wrap">
          <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            سیستم آنلاین و متصل به ووکامرس
          </span>
          <span className="text-gray-500">|</span>
          <span>Database: <code className="text-lime-400 font-mono">PostgreSQL</code></span>
          <span className="text-gray-500">|</span>
          <span>API: <code className="text-gray-300 font-mono">v1-Live</code></span>
        </div>

        <p className="flex items-center gap-1 text-gray-400">
          <span>تمامی حقوق متعلق به پلتفرم Onito است • طراحی با قالب Immersive Dark</span>
          <Heart className="w-3.5 h-3.5 text-lime-500 fill-lime-500" />
        </p>
      </div>

    </footer>
  );
};
