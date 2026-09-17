"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatNumberFa } from "@/lib/format";
import { StatCard, Spinner, ErrorBox } from "@/components/ui";

interface PublisherStats {
  activeProducts: number;
  ordersCount: number;
  salesTotalToman: number;
  grossOrderTotalToman?: number;
  paidOrdersCount?: number;
  pendingPaymentOrdersCount?: number;
  installmentOrdersCount?: number;
  salesTodayToman?: number;
  salesMonthToman?: number;
  pendingReceipts: number;
  unsettledAmountToman: number;
  activeCampaigns: number;
  outOfStockProducts: number;
  installments?: {
    scheduledToman: number;
    paidToman: number;
    outstandingToman: number;
    overdueToman: number;
    paidCount: number;
    pendingCount: number;
    overdueCount: number;
    collectionRatePercent: number;
  };
  monthlySales?: { month: string; salesToman: number; ordersCount: number }[];
  cancelled?: {
    count: number;
    valueToman: number;
    cancelledCount: number;
    refundedCount: number;
  };
}

/** Gregorian YYYY-MM → Persian month name. */
function monthLabelFa(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  try {
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", { month: "long" })
      .format(new Date(Date.UTC(y, m - 1, 1)));
  } catch {
    return monthKey;
  }
}

/** Horizontal bar chart of monthly sales (pure CSS). */
function SalesTrendChart({
  data,
}: {
  data: NonNullable<PublisherStats["monthlySales"]>;
}) {
  const max = useMemo(
    () => Math.max(1, ...data.map((p) => p.salesToman)),
    [data]
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex items-baseline justify-between">
        <h3 className="text-sm font-bold text-slate-700">
          روند فروش ۶ ماه اخیر
        </h3>
        <span className="text-xs text-slate-400">بیشترین: {formatToman(max)}</span>
      </div>
      <div className="space-y-3">
        {data.map((p) => {
          const pct = Math.round((p.salesToman / max) * 100);
          return (
            <div key={p.month} className="flex items-center gap-3">
              <span className="w-16 shrink-0 text-xs text-slate-500">
                {monthLabelFa(p.month)}
              </span>
              <div className="h-6 flex-1 overflow-hidden rounded-md bg-slate-100">
                <div
                  className="flex h-full items-center justify-end rounded-md bg-gradient-to-l from-sky-600 to-sky-400 px-2 transition-all"
                  style={{ width: `${Math.max(pct, p.salesToman > 0 ? 8 : 0)}%` }}
                >
                  {pct >= 35 ? (
                    <span className="text-[10px] font-semibold text-white tabular-nums">
                      {formatNumberFa(Math.round(p.salesToman / 1_000_000))}M
                    </span>
                  ) : null}
                </div>
              </div>
              <span className="w-24 shrink-0 text-left text-xs text-slate-500 tabular-nums">
                {pct >= 35
                  ? `${formatNumberFa(p.ordersCount)} سفارش`
                  : formatToman(p.salesToman)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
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

  const inst = stats.installments;

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">داشبورد</h1>
        <p className="mt-1 text-xs text-slate-500">
          نمای کلی عملکرد محصولات شما — به‌روزرسانی زنده از سرور
        </p>
      </header>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-bold text-slate-700">فروش</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            label="فروش کل (واقعی)"
            value={formatToman(stats.grossOrderTotalToman ?? 0)}
            hint="همهٔ سفارش‌های واقعی به‌جز لغو/مرجوعی — شامل اقساطی‌های در انتظار پرداخت"
          />
          <StatCard
            label="وصول‌شده (پرداخت‌شده)"
            value={formatToman(stats.salesTotalToman)}
            hint="جمع مبلغ سفارش‌های غیرلغو که پولشان وصول شده — اقساطیِ پرداخت جزئی هم همین‌جا است"
          />
          <StatCard
            label="فروش این ماه"
            value={formatToman(stats.salesMonthToman ?? 0)}
          />
          <StatCard
            label="فروش امروز"
            value={formatToman(stats.salesTodayToman ?? 0)}
          />
          <StatCard
            label="کل سفارش‌ها (واقعی)"
            value={formatNumberFa(stats.ordersCount)}
            hint={
              stats.pendingPaymentOrdersCount !== undefined
                ? `${formatNumberFa(stats.paidOrdersCount ?? 0)} پرداخت‌شده + ${formatNumberFa(stats.pendingPaymentOrdersCount)} در انتظار پرداخت`
                : stats.paidOrdersCount !== undefined
                  ? `${formatNumberFa(stats.paidOrdersCount)} پرداخت‌شده`
                  : undefined
            }
          />
          <StatCard
            label="در انتظار پرداخت"
            value={formatNumberFa(stats.pendingPaymentOrdersCount ?? 0)}
            hint="اقساطی‌هایی که هنوز پولی وصول نشده — جزو فروش واقعی هستند"
          />
          <StatCard
            label="سفارش‌های اقساطی فعال"
            value={formatNumberFa(stats.installmentOrdersCount ?? 0)}
            hint="در حال پرداخت اقساط"
          />
        </div>
      </section>

      {inst ? (
        <section className="mb-8">
          <h2 className="mb-3 text-sm font-bold text-slate-700">
            اقساط و مطالبات
          </h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm font-bold text-slate-700">
                  نرخ وصول اقساط
                </h3>
                <span className="text-lg font-bold text-slate-900 tabular-nums">
                  ٪{formatNumberFa(Math.min(100, inst.collectionRatePercent))}
                </span>
              </div>
              <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="bg-emerald-500 transition-all"
                  style={{
                    width: `${Math.min(100, inst.collectionRatePercent)}%`,
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  پرداخت‌شده: {formatToman(inst.paidToman)}
                </span>
                <span className="flex items-center gap-1.5 text-slate-600">
                  <span className="h-2 w-2 rounded-full bg-slate-300" />
                  باقی‌مانده: {formatToman(inst.outstandingToman)}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <StatCard
                label="کل اقساط (برنامه‌ریزی‌شده)"
                value={formatToman(inst.scheduledToman)}
              />
              <StatCard
                label="اقساط پرداخت‌شده"
                value={formatToman(inst.paidToman)}
                hint={`${formatNumberFa(inst.paidCount)} قسط`}
              />
              <StatCard
                label="باقی‌مانده اقساط"
                value={formatToman(inst.outstandingToman)}
                hint={`${formatNumberFa(inst.pendingCount)} قسطِ هنوز پرداخت‌نشده (شامل معوق)`}
              />
              <StatCard
                label="اقساط معوق (سررسید گذشته)"
                value={formatToman(inst.overdueToman)}
                hint={`${formatNumberFa(inst.overdueCount)} قسط معوق`}
              />
            </div>
          </div>
        </section>
      ) : null}

      {stats.monthlySales && stats.monthlySales.length > 0 ? (
        <section className="mb-8">
          <SalesTrendChart data={stats.monthlySales} />
        </section>
      ) : null}

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-bold text-slate-700">
          محصولات و عملیات
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            label="محصولات فعال"
            value={formatNumberFa(stats.activeProducts)}
          />
          <StatCard
            label="محصولات ناموجود"
            value={formatNumberFa(stats.outOfStockProducts)}
          />
          <StatCard
            label="کمپین‌های فعال"
            value={formatNumberFa(stats.activeCampaigns)}
          />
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
          {stats.cancelled ? (
            <StatCard
              label="لغوشده / مرجوعی"
              value={formatNumberFa(stats.cancelled.count)}
              hint={`${formatToman(stats.cancelled.valueToman)} — جزو فروش محاسبه نمی‌شود`}
            />
          ) : null}
        </div>
      </section>

      {stats.pendingReceipts > 0 ? (
        <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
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
