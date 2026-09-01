"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatNumberFa } from "@/lib/format";
import { StatCard, Spinner, ErrorBox } from "@/components/ui";

interface PublisherStats {
  activeProducts: number;
  ordersCount: number;
  salesTotalToman: number;
  pendingReceipts: number;
  unsettledAmountToman: number;
  activeCampaigns: number;
  outOfStockProducts: number;
}

export default function DashboardPage() {
  const { api } = useAuth();
  const [stats, setStats] = useState<PublisherStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.reports
      .dashboard()
      .then((res) => {
        if (!cancelled) setStats(res as unknown as PublisherStats);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت آمار");
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  if (error) return <ErrorBox message={error} />;
  if (!stats)
    return (
      <div className="flex justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">داشبورد</h1>
        <p className="mt-1 text-xs text-slate-500">
          نمای کلی عملکرد محصولات شما — به‌روزرسانی زنده از سرور
        </p>
      </header>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard
          label="فروش کل"
          value={formatToman(stats.salesTotalToman)}
          hint="جمع مبلغ سفارش‌های پرداخت‌شدهٔ محصولات شما"
        />
        <StatCard label="کل سفارش‌ها" value={formatNumberFa(stats.ordersCount)} />
        <StatCard label="محصولات فعال" value={formatNumberFa(stats.activeProducts)} />
        <StatCard
          label="رسیدهای در انتظار بررسی"
          value={formatNumberFa(stats.pendingReceipts)}
          hint="سفارش‌هایی که باید تأیید یا رد کنید"
        />
        <StatCard
          label="تسویه‌نشده"
          value={formatToman(stats.unsettledAmountToman)}
          hint="سهم شما از دوره‌های باز"
        />
        <StatCard
          label="کمپین‌های فعال"
          value={formatNumberFa(stats.activeCampaigns)}
        />
      </div>

      {stats.pendingReceipts > 0 ? (
        <div className="mt-6 flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
          <p className="text-sm text-sky-800">
            {formatNumberFa(stats.pendingReceipts)} رسید پرداخت در انتظار بررسی
            دارید.
          </p>
          <Link
            href="/receipts"
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700"
          >
            بررسی رسیدها
          </Link>
        </div>
      ) : null}
    </div>
  );
}
