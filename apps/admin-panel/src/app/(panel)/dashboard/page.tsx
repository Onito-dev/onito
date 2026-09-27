"use client";

import { useEffect, useMemo, useState } from "react";
import type { DashboardStats } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatNumberFa, formatToman } from "@/lib/format";
import { StatCard, Spinner, ErrorBox } from "@/components/ui";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 text-sm font-bold text-slate-700">{children}</h2>
  );
}

const MONTH_LABELS_FA = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
];

/** Gregorian YYYY-MM → Persian month name via Intl (fa-IR calendar). */
function monthLabelFa(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(Date.UTC(y, m - 1, 1));
  const fmt = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { month: "long" });
  try {
    return fmt.format(d);
  } catch {
    return MONTH_LABELS_FA[(m - 1) % 12];
  }
}

/** Simple horizontal bar chart of monthly sales (pure CSS, no deps). */
function SalesTrendChart({ data }: { data: DashboardStats["monthlySales"] }) {
  const { bars, max } = useMemo(() => {
    const max = Math.max(1, ...data.map((p) => p.salesToman));
    return { max, bars: data };
  }, [data]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex items-baseline justify-between">
        <h3 className="text-sm font-bold text-slate-700">روند فروش ۶ ماه اخیر</h3>
        <span className="text-xs text-slate-400">
          بیشترین: {formatToman(max)}
        </span>
      </div>
      <div className="space-y-3">
        {bars.map((p) => {
          const pct = Math.round((p.salesToman / max) * 100);
          return (
            <div key={p.month} className="flex items-center gap-3">
              <span className="w-16 shrink-0 text-xs text-slate-500">
                {monthLabelFa(p.month)}
              </span>
              <div className="h-6 flex-1 overflow-hidden rounded-md bg-slate-100">
                <div
                  className="flex h-full items-center justify-end rounded-md bg-gradient-to-l from-violet-500 to-violet-400 px-2 transition-all"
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
                {pct >= 35 ? `${formatNumberFa(p.ordersCount)} سفارش` : formatToman(p.salesToman)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Collection-rate progress bar for installments. */
function CollectionRateBar({
  paidToman,
  outstandingToman,
  collectionRatePercent,
}: {
  paidToman: number;
  outstandingToman: number;
  collectionRatePercent: number;
}) {
  const paidPct = Math.min(100, collectionRatePercent);
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-bold text-slate-700">نرخ وصول اقساط</h3>
        <span className="text-lg font-bold text-slate-900 tabular-nums">
          ٪{formatNumberFa(paidPct)}
        </span>
      </div>
      <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">
        <div
          className="bg-emerald-500 transition-all"
          style={{ width: `${paidPct}%` }}
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span className="flex items-center gap-1.5 text-slate-600">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          پرداخت‌شده: {formatToman(paidToman)}
        </span>
        <span className="flex items-center gap-1.5 text-slate-600">
          <span className="h-2 w-2 rounded-full bg-slate-300" />
          باقی‌مانده: {formatToman(outstandingToman)}
        </span>
      </div>
    </div>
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
              <StatCard
                label="فروش کل (واقعی)"
                value={formatToman(stats.grossOrderTotalToman)}
                hint="همهٔ سفارش‌های واقعی به‌جز لغو/مرجوعی — شامل اقساطی‌های در انتظار پرداخت"
              />
              <StatCard
                label="وصول‌شده (پرداخت‌شده)"
                value={formatToman(stats.salesTotalToman)}
                hint="مبالغی که واقعاً دریافت شده‌اند (رسیدهای تأییدشده + اقساط پرداخت‌شده + تسویه با کیف پول). اقساط پرداخت‌نشده در بخش «اقساط و مطالبات» است"
              />
              <StatCard
                label="سفارش‌های پرداخت‌شده"
                value={formatNumberFa(stats.paidOrdersCount)}
                hint={
                  stats.pendingPaymentOrdersCount
                    ? `+ ${formatNumberFa(stats.pendingPaymentOrdersCount)} سفارش در انتظار پرداخت (واقعی و جزو فروش)`
                    : undefined
                }
              />
              <StatCard
                label="سفارش‌های اقساطی فعال"
                value={formatNumberFa(stats.installmentOrdersCount)}
                hint="پرداخت جزئی — در حال قسط‌بندی"
              />
              <StatCard
                label="لغوشده / مرجوعی"
                value={formatNumberFa(stats.cancelled.count)}
                hint={`${formatToman(stats.cancelled.valueToman)} — جدا از فروش`}
              />
            </div>
          </section>

          <section>
            <SectionTitle>اقساط و مطالبات</SectionTitle>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <CollectionRateBar
                paidToman={stats.installments.paidToman}
                outstandingToman={stats.installments.outstandingToman}
                collectionRatePercent={stats.installments.collectionRatePercent}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <StatCard
                  label="کل اقساط (برنامه‌ریزی‌شده)"
                  value={formatToman(stats.installments.scheduledToman)}
                />
                <StatCard
                  label="اقساط پرداخت‌شده"
                  value={formatToman(stats.installments.paidToman)}
                  hint={`${formatNumberFa(stats.installments.paidCount)} قسط`}
                />
                <StatCard
                  label="باقی‌مانده اقساط"
                  value={formatToman(stats.installments.outstandingToman)}
                  hint={`${formatNumberFa(stats.installments.pendingCount)} قسط آینده`}
                />
                <StatCard
                  label="اقساط معوق (سررسید گذشته)"
                  value={formatToman(stats.installments.overdueToman)}
                  hint={`${formatNumberFa(stats.installments.overdueCount)} قسط معوق`}
                />
              </div>
            </div>
          </section>

          <section>
            <SalesTrendChart data={stats.monthlySales} />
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
              {/* No «تسویه‌نشده» hint: publishers are paid directly
                  (card-to-card) and confirm the receipt themselves, so the
                  platform holds no payable balance for them. */}
              <StatCard
                label="ناشران"
                value={formatNumberFa(stats.publishersCount)}
              />
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
