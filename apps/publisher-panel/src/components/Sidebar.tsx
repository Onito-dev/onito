"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  ReceiptText,
  Megaphone,
  CalendarClock,
  BarChart3,
  ClipboardList,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

const NAV_ITEMS = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { href: "/campaigns", label: "کمپین‌ها", icon: Megaphone },
  { href: "/receipts", label: "بررسی رسیدها", icon: ReceiptText },
  { href: "/products", label: "محصولات", icon: Package },
  { href: "/orders", label: "سفارش‌ها", icon: ShoppingCart },
  { href: "/installments", label: "اقساط", icon: CalendarClock },
  { href: "/approvals", label: "درخواست‌های من", icon: ClipboardList },
  { href: "/reports/product-sales", label: "گزارش فروش محصولات", icon: BarChart3 },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);

  // Close the drawer whenever the route changes.
  useEffect(() => {
    setOpen(false);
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
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              isActive(href)
                ? "bg-sky-50 text-sky-700"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Icon className="h-[18px] w-[18px]" />
            {label}
          </Link>
        ))}
      </nav>

      {/* User */}
      <div className="border-t border-slate-200 p-4">
        <div className="mb-3 truncate text-xs font-medium text-slate-700">
          {me?.user?.displayName || me?.user?.phone || "کاربر"}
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
      </div>
    </>
  );

  return (
    <>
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
