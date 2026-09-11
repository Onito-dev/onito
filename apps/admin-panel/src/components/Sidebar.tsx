"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Store,
  Rocket,
  CreditCard,
  Warehouse,
  CalendarClock,
  Ticket,
  Truck,
  Bell,
  BarChart3,
  Puzzle,
  Settings,
  LogOut,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

const NAV_ITEMS = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { href: "/products", label: "محصولات", icon: Package },
  { href: "/campaigns", label: "کمپین‌ها", icon: Rocket },
  { href: "/orders", label: "سفارش‌ها", icon: ShoppingCart },
  { href: "/payments", label: "پرداخت‌ها", icon: CreditCard },
  { href: "/inventory", label: "انبار", icon: Warehouse },
  { href: "/installments", label: "اقساط", icon: CalendarClock },
  { href: "/payment-plans", label: "طرح‌های اقساطی", icon: Puzzle },
  { href: "/coupons", label: "کدهای تخفیف", icon: Ticket },
  { href: "/shipping", label: "ارسال", icon: Truck },
  { href: "/customers", label: "مشتریان", icon: Users },
  { href: "/publishers", label: "ناشران", icon: Store },
  { href: "/reports/product-sales", label: "گزارش فروش محصولات", icon: BarChart3 },
  { href: "/notifications", label: "اعلان‌ها", icon: Bell },
  { href: "/settings", label: "تنظیمات", icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { me, logout } = useAuth();

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-l border-slate-200 bg-white">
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
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              isActive(href)
                ? "bg-indigo-50 text-indigo-700"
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
          {me?.roles?.length ? (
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
      </div>
    </aside>
  );
}
