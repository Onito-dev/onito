"use client";

import Link, { useLinkStatus } from "next/link";
import type { LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, createContext, useContext, useState, useCallback } from "react";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Store,
  Rocket,
  Newspaper,
  Search,
  CreditCard,
  ReceiptText,
  ClipboardList,
  Warehouse,
  MessageSquare,
  Music2,
  CalendarClock,
  Ticket,
  Award,
  Truck,
  Bell,
  BarChart3,
  Coins,
  Puzzle,
  Settings,
  ShieldCheck,
  History,
  LogIn,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { NavProgress } from "@/components/ui";

const NAV_ITEMS = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { href: "/products", label: "محصولات", icon: Package },
  { href: "/seo", label: "سئو و محتوا", icon: Search },
  { href: "/campaigns", label: "کمپین‌ها", icon: Rocket },
  { href: "/orders", label: "سفارش‌ها", icon: ShoppingCart },
  { href: "/purchase-list", label: "لیست سفارش بازی", icon: ClipboardList },
  { href: "/payments", label: "پرداخت‌ها", icon: CreditCard },
  { href: "/receipts", label: "بررسی رسیدها", icon: ReceiptText },
  { href: "/inventory", label: "انبار", icon: Warehouse },
  { href: "/music", label: "موسیقی بردگیم", icon: Music2 },
  { href: "/reviews", label: "نظرهای محصولات", icon: MessageSquare },
  { href: "/installments", label: "اقساط", icon: CalendarClock },
  { href: "/payment-plans", label: "طرح‌های اقساطی", icon: Puzzle },
  { href: "/rewards", label: "مدال‌ها و جوایز", icon: Award },
  { href: "/coupons", label: "کدهای تخفیف", icon: Ticket },
  { href: "/shipping", label: "ارسال", icon: Truck },
  { href: "/customers", label: "مشتریان", icon: Users },
  { href: "/publishers", label: "ناشران", icon: Store },
  { href: "/approvals", label: "تأیید تغییرات", icon: ShieldCheck },
  { href: "/content", label: "مدیریت محتوا", icon: Newspaper },
  { href: "/reports/product-sales", label: "گزارش فروش محصولات", icon: BarChart3 },
  { href: "/reports/cashback", label: "گزارش کش‌بک", icon: Coins },
  { href: "/audit-logs", label: "گزارش رویدادها", icon: History },
  { href: "/notifications", label: "اعلان‌ها", icon: Bell },
  { href: "/torob", label: "ترب", icon: Store },
  { href: "/settings", label: "تنظیمات", icon: Settings },
];

type SidebarContextValue = {
  open: boolean;
  setOpen: (v: boolean) => void;
};

const SidebarContext = createContext<SidebarContextValue>({
  open: false,
  setOpen: () => {},
});

export function useMobileNav() {
  return useContext(SidebarContext);
}

/**
 * Renders a nav item's inner content. `useLinkStatus` needs to live under the
 * `<Link>` it reports on, which is why this is a separate component: it shows
 * a spinner the moment navigation starts, so a click is never silent.
 */
function NavItemBody({
  icon: Icon,
  label,
  clicked,
}: {
  icon: LucideIcon;
  label: string;
  clicked: boolean;
}) {
  const { pending } = useLinkStatus();
  const isLoading = pending || clicked;

  return (
    <>
      {isLoading ? (
        <span
          aria-hidden="true"
          className="h-[18px] w-[18px] shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70"
        />
      ) : (
        <Icon className="h-[18px] w-[18px] shrink-0" />
      )}
      <span className={isLoading ? "opacity-70" : undefined}>{label}</span>
    </>
  );
}

function SidebarContent({
  onNavigate,
  pendingHref,
  onNavigateStart,
}: {
  onNavigate?: () => void;
  pendingHref: string | null;
  onNavigateStart: (href: string) => void;
}) {
  const pathname = usePathname();
  const { me, logout } = useAuth();

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

  return (
    <>
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-sm font-black text-white">
          O
        </div>
        <div>
          <div className="text-sm font-bold text-slate-900">پنل مدیریت</div>
          <div className="text-[11px] text-slate-400">اونیتو</div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {NAV_ITEMS.map(({ href, label, icon }) => {
          const pending = pendingHref === href;
          return (
            <Link
              key={href}
              href={href}
              onClick={() => {
                onNavigateStart(href);
                onNavigate?.();
              }}
              aria-current={isActive(href) ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive(href) || pending
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <NavItemBody icon={icon} label={label} clicked={pending} />
            </Link>
          );
        })}
      </nav>

      {/* User — signed out, this is a sign-in prompt, never a fake identity. */}
      <div className="border-t border-slate-200 p-4">
        {me?.user ? (
          <>
            <div className="mb-3 truncate text-xs font-medium text-slate-700">
              {me.user.displayName || me.user.phone}
              {me.roles?.length ? (
                <span className="mt-0.5 block text-[11px] font-normal text-slate-400">
                  {me.roles.join("، ")}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={logout}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
            >
              <LogOut className="h-4 w-4" />
              خروج از حساب
            </button>
          </>
        ) : (
          <Link
            href="/login"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
          >
            <LogIn className="h-4 w-4" />
            وارد شوید
          </Link>
        )}
      </div>
    </>
  );
}

export default function Sidebar() {
  const [open, setOpen] = useState(false);
  const setOpenSafe = useCallback((v: boolean) => setOpen(v), []);
  // Set on click, cleared once the new route commits. Both frames matter: the
  // click gives instant feedback, the pathname change is what ends it.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const startNavigate = useCallback((href: string) => setPendingHref(href), []);

  // Close the drawer and stop the pending state whenever the route changes.
  const pathname = usePathname();
  useEffect(() => {
    setOpen(false);
    setPendingHref(null);
  }, [pathname]);

  // Prevent body scroll while the drawer is open.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <SidebarContext.Provider value={{ open, setOpen: setOpenSafe }}>
      {pendingHref ? <NavProgress /> : null}

      {/* Desktop sidebar (RTL: visually on the right) */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-l border-slate-200 bg-white lg:flex">
        <SidebarContent
          pendingHref={pendingHref}
          onNavigateStart={startNavigate}
        />
      </aside>

      {/* Mobile top bar with hamburger */}
      <header className="fixed inset-x-0 top-0 z-40 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-xs font-black text-white">
            O
          </div>
          <span className="text-sm font-bold text-slate-900">پنل مدیریت اونیتو</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          aria-label="باز کردن منو"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile drawer + overlay */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col border-l border-slate-200 bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute left-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="بستن منو"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent
              pendingHref={pendingHref}
              onNavigateStart={startNavigate}
              onNavigate={() => setOpen(false)}
            />
          </aside>
        </div>
      ) : null}
    </SidebarContext.Provider>
  );
}
