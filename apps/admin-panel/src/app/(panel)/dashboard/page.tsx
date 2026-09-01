"use client";

import { useEffect, useState } from "react";
import type { DashboardStats } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatNumberFa, formatToman } from "@/lib/format";
import { StatCard, Spinner, ErrorBox } from "@/components/ui";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 text-sm font-bold text-slate-700">{children}</h2>
  );
}

export default function DashboardPage() {
  const { api } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.reports
      .dashboard()
      .then((res) => {
        if (!cancelled) setStats(res);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(
            err instanceof Error ? err.message : "خطا در دریافت آمار داشبورد"
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">داشبورد</h1>
        <p className="mt-1 text-xs text-slate-500">
          نمای کلی وضعیت فروشگاه — به‌روزرسانی زنده از سرور
        </p>
      </header>

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : error ? (
        <ErrorBox message={error} />
      ) : stats ? (
        <div className="space-y-8">
          <section>
            <SectionTitle>فروش</SectionTitle>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard label="فروش امروز" value={formatToman(stats.salesTodayToman)} />
              <StatCard label="فروش این ماه" value={formatToman(stats.salesMonthToman)} />
              <StatCard label="فروش کل" value={formatToman(stats.salesTotalToman)} />
            </div>
          </section>

          <section>
            <SectionTitle>سفارش‌ها و پرداخت‌ها</SectionTitle>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="کل سفارش‌ها"
                value={formatNumberFa(stats.ordersCount)}
                hint={`${formatNumberFa(stats.newOrdersCount)} سفارش جدید امروز`}
              />
              <StatCard
                label="پرداخت‌های موفق"
                value={formatNumberFa(stats.paymentsSucceeded)}
              />
              <StatCard
                label="پرداخت‌های ناموفق"
                value={formatNumberFa(stats.paymentsFailed)}
              />
              <StatCard
                label="مشتریان"
                value={formatNumberFa(stats.customersCount)}
              />
            </div>
          </section>

          <section>
            <SectionTitle>محصولات و موجودی</SectionTitle>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard
                label="محصولات فعال"
                value={formatNumberFa(stats.activeProducts)}
              />
              <StatCard
                label="کم‌موجود"
                value={formatNumberFa(stats.lowStockProducts)}
              />
              <StatCard
                label="ناموجود"
                value={formatNumberFa(stats.outOfStockProducts)}
              />
            </div>
          </section>

          <section>
            <SectionTitle>کیک‌استارتر و ناشران</SectionTitle>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard
                label="کمپین‌های فعال"
                value={formatNumberFa(stats.activeCampaigns)}
              />
              <StatCard
                label="فروش کیک‌استارتر"
                value={formatToman(stats.kickstarterSalesToman)}
              />
              <StatCard
                label="ناشران"
                value={formatNumberFa(stats.publishersCount)}
                hint={`${formatToman(stats.unsettledAmountToman)} تسویه‌نشده`}
              />
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
