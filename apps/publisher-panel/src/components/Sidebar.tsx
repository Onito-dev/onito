"use client";

import Link, { useLinkStatus } from "next/link";
import type { LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Package,
  Warehouse,
  Users,
  ShoppingCart,
  ReceiptText,
  Megaphone,
  Ticket,
  Award,
  CalendarClock,
  BarChart3,
  ClipboardList,
  LogIn,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { NavProgress } from "@/components/ui";

const NAV_ITEMS: { href: string; label: string; icon: LucideIcon; permission?: string }[] = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard, permission: "dashboard.read" },
  { href: "/campaigns", label: "کمپین‌ها", icon: Megaphone, permission: "campaigns.read" },
  { href: "/receipts", label: "بررسی رسیدها", icon: ReceiptText, permission: "payments.verify" },
  { href: "/products", label: "محصولات", icon: Package, permission: "products.read" },
  { href: "/inventory", label: "مدیریت انبار", icon: Warehouse, permission: "inventory.read" },
  { href: "/customers", label: "مشتریان", icon: Users, permission: "orders.read" },
  { href: "/orders", label: "سفارش‌ها", icon: ShoppingCart, permission: "orders.read" },
  { href: "/installments", label: "اقساط", icon: CalendarClock, permission: "orders.read" },
  { href: "/rewards", label: "مدال‌ها و جوایز", icon: Award, permission: "rewards.read" },
  { href: "/coupons", label: "کدهای تخفیف", icon: Ticket, permission: "coupons.read" },
  { href: "/approvals", label: "درخواست‌های من", icon: ClipboardList, permission: "approvals.read" },
  { href: "/reports/product-sales", label: "گزارش فروش محصولات", icon: BarChart3, permission: "reports.read" },
];

/**
 * A nav item's inner content. `useLinkStatus` must live under the `<Link>` it
 * reports on, so pending feedback is a separate component: the spinner appears
 * the moment navigation starts, instead of the click looking ignored.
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

export default function Sidebar() {
  const pathname = usePathname();
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);
  // Set on click, cleared once the new route commits — the click gives instant
  // feedback and the pathname change is what ends it.
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  // Close the drawer and stop the pending state whenever the route changes.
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

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

  const content = (
    <>
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-sm font-black text-white">
          P
        </div>
        <div>
          <div className="text-sm font-bold text-slate-900">پنل ناشران</div>
          <div className="text-[11px] text-slate-400">اونیتو</div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {NAV_ITEMS.filter((item) => {
          if (!item.permission) return true;
          if (!me) return true;
          return Array.isArray(me.permissions) ? me.permissions.includes(item.permission) : true;
        }).map(({ href, label, icon }) => {
          const pending = pendingHref === href;
          return (
            <Link
              key={href}
              href={href}
              onClick={() => {
                setPendingHref(href);
                setOpen(false);
              }}
              aria-current={isActive(href) ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive(href) || pending
                  ? "bg-sky-50 text-sky-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <NavItemBody icon={icon} label={label} clicked={pending} />
            </Link>
          );
        })}
      </nav>

      <a
        href={`${(process.env.NEXT_PUBLIC_STOREFRONT_URL || (process.env.NODE_ENV === "production" ? "https://onito.ir" : "http://localhost:3000")).replace(/\/$/, "")}/profile`}
        className="mx-3 mb-3 flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-sky-700 hover:bg-sky-50"
      >
        <ShoppingCart className="h-[18px] w-[18px]" />
        پنل مشتری و خرید شخصی
      </a>

      {/* User — signed out, this is a sign-in prompt, never a fake identity. */}
      <div className="border-t border-slate-200 p-4">
        {me?.user ? (
          <>
            <div className="mb-3 truncate text-xs font-medium text-slate-700">
              {me.user.displayName || me.user.phone}
              <span className="mt-0.5 block text-[11px] font-normal text-slate-400">
                ناشر
              </span>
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
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-700"
          >
            <LogIn className="h-4 w-4" />
            وارد شوید
          </Link>
        )}
      </div>
    </>
  );

  return (
    <>
      {pendingHref ? <NavProgress /> : null}

      {/* Desktop sidebar (RTL: visually on the right) */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-l border-slate-200 bg-white lg:flex">
        {content}
      </aside>

      {/* Mobile top bar with hamburger */}
      <header className="fixed inset-x-0 top-0 z-40 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-600 text-xs font-black text-white">
            P
          </div>
          <span className="text-sm font-bold text-slate-900">پنل ناشران اونیتو</span>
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
            {content}
          </aside>
        </div>
      ) : null}
    </>
  );
}
