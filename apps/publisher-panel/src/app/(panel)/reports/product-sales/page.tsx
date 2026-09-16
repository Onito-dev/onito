"use client";

import React, { useEffect, useState } from "react";
import {
  Puzzle,
  ShoppingCart,
  FileText,
  Printer,
  BadgeCheck,
  Hourglass,
  AlertTriangle,
  Banknote,
  CalendarClock,
  XCircle,
} from "lucide-react";
import type {
  ProductSalesReport,
  ProductSalesRow,
  InstallmentStats,
} from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatNumberFa } from "@/lib/format";
import { Spinner, ErrorBox, EmptyState } from "@/components/ui";
import GameSalesExportModal from "@/components/GameSalesExportModal";

/**
 * مجموع خرید محصولات ناشر — how many units of each of the publisher's games
 * were bought in total and how many carried addons. Scoped server-side to
 * the publisher's own products.
 */
export default function ProductSalesPage() {
  const { api } = useAuth();
  const [report, setReport] = useState<ProductSalesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportFor, setExportFor] = useState<ProductSalesRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.reports
      .productSales()
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت گزارش فروش");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="mb-2">
        <h1 className="text-xl font-bold text-slate-900">گزارش مجموع خرید و خروجی آمار بازی‌ها</h1>
        <p className="mt-1 text-xs text-slate-500">
          تعداد کل نسخه‌های خریداری‌شدهٔ هر محصول ناشر، تفکیک افزونه‌ها و خروجی رسمی لیست مشتریان به صورت PDF
        </p>
      </header>

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : error ? (
        <ErrorBox message={error} />
      ) : !report || report.rows.length === 0 ? (
        <EmptyState
          title="فروشی ثبت نشده است"
          description="پس از پرداخت سفارش‌های محصولات شما، آمار این صفحه به‌روز می‌شود."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatBox label="مجموع اقلام فروخته‌شده" value={formatNumberFa(report.totals.totalQuantity)} unit="عدد" hint={`${formatNumberFa(report.totals.paidQuantity)} پرداختی + ${formatNumberFa(report.totals.pendingQuantity)} در انتظار پرداخت`} />
            <StatBox label="مجموع فروش (واقعی)" value={formatToman(report.totals.salesToman)} hint={report.totals.pendingToman > 0 ? `${formatToman(report.totals.pendingToman)} آن در انتظار پرداخت است` : undefined} />
            <StatBox
              label="افزونه‌های فروخته‌شده"
              value={formatNumberFa(report.totals.addonsQuantity)}
              unit="عدد"
              icon={<Puzzle className="h-4 w-4 text-violet-500" />}
            />
            <StatBox label="فروش افزونه‌ها" value={formatToman(report.totals.addonsSalesToman)} />
          </div>

          {report.totals.pendingQuantity > 0 ? (
            <div className="mb-6 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <Hourglass className="h-5 w-5 shrink-0 text-amber-500" />
              <p className="text-sm text-amber-800">
                <span className="font-bold">{formatNumberFa(report.totals.pendingQuantity)} واحد</span>
                {' '}در {' '}
                <span className="font-bold">{formatNumberFa(report.totals.pendingOrdersCount)} سفارش در انتظار پرداخت</span>
                {' '}— این‌ها سفارش‌های واقعی (عمدتاً اقساطی) هستند و جزو فروش بالا شمرده شده‌اند؛ فقط هنوز پولی وصول نشده.
              </p>
            </div>
          ) : null}
          {/* Cancelled/refunded — reported separately so sales stay honest */}
          {report.totals.cancelledQuantity > 0 ? (
            <div className="mb-6 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
              <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
              <p className="text-sm text-rose-800">
                <span className="font-bold">{formatNumberFa(report.totals.cancelledQuantity)} واحد</span>
                {' '}در {' '}
                <span className="font-bold">{formatNumberFa(report.totals.cancelledOrdersCount)} سفارش لغوشده/مرجوعی</span>
                {' '}— این اقلام در آمار فروش بالا محاسبه نشده‌اند.
              </p>
            </div>
          ) : null}

          {/* Installment collection summary across the publisher's products */}
          <CollectionSummaryCard stats={report.totals.installments} />

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">محصول</th>
                  <th className="px-4 py-3 text-start">تعداد خریداری‌شده</th>
                  <th className="px-4 py-3 text-start">سفارش‌ها</th>
                  <th className="px-4 py-3 text-start">سفارش‌های دارای افزونه</th>
                  <th className="px-4 py-3 text-start">افزونه‌های فروخته‌شده</th>
                  <th className="px-4 py-3 text-start">فروش کل</th>
                  <th className="px-4 py-3 text-start">اقساط پرداخت‌شده</th>
                  <th className="px-4 py-3 text-start">اقساط باقی‌مانده</th>
                  <th className="px-4 py-3 text-start">اقساط معوق</th>
                  <th className="px-4 py-3 text-start">واحدهای لغوشده</th>
                  <th className="px-4 py-3 text-center">عملیات و خروجی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rows.map((row: ProductSalesRow) => (
                  <tr key={row.productId} className="transition-colors hover:bg-slate-50">
                    <td className="max-w-64 px-4 py-3.5">
                      <div className="font-semibold text-slate-900">{row.titleFa}</div>
                      {row.titleEn ? (
                        <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">
                          {row.titleEn}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums font-bold text-slate-900">
                      {formatNumberFa(row.totalQuantity)}
                      {row.pendingQuantity > 0 && (
                        <div className="mt-0.5 text-[10px] font-normal text-amber-600">
                          {formatNumberFa(row.paidQuantity)} پرداختی + {formatNumberFa(row.pendingQuantity)} در انتظار پرداخت
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">
                      <span className={`inline-flex items-center gap-1 font-semibold ${row.cancelledQuantity > 0 ? "text-slate-500" : "text-slate-300"}`}>
                        <XCircle className={`h-3.5 w-3.5 ${row.cancelledQuantity > 0 ? "text-rose-400" : "text-slate-200"}`} />
                        {formatNumberFa(row.cancelledQuantity)}
                      </span>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {row.cancelledQuantity > 0 ? `${formatNumberFa(row.cancelledOrdersCount)} سفارش لغو/مرجوع` : "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-slate-600">
                      {formatNumberFa(row.ordersCount)}
                      {row.pendingOrdersCount > 0 && (
                        <div className="mt-0.5 text-[10px] text-amber-600">
                          {formatNumberFa(row.paidOrdersCount)} پرداخت‌شده + {formatNumberFa(row.pendingOrdersCount)} در انتظار
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-violet-700">
                      <span className="inline-flex items-center gap-1.5">
                        <Puzzle className="h-3.5 w-3.5" />
                        {formatNumberFa(row.ordersWithAddons)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-slate-600">
                      {formatNumberFa(row.addonsQuantity)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 tabular-nums font-bold text-slate-900">
                      {formatToman(row.salesToman)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <BadgeCheck className="h-3.5 w-3.5 text-emerald-500" />
                        {formatToman(row.installments.paidToman)}
                      </span>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {formatNumberFa(row.installments.paidCount)} قسط
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <Hourglass className="h-3.5 w-3.5 text-amber-500" />
                        {formatToman(row.installments.outstandingToman)}
                      </span>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {formatNumberFa(row.installments.pendingCount)} قسط
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 tabular-nums">
                      <span className={`inline-flex items-center gap-1 font-semibold ${row.installments.overdueToman > 0 ? "text-rose-700" : "text-slate-400"}`}>
                        <AlertTriangle className={`h-3.5 w-3.5 ${row.installments.overdueToman > 0 ? "text-rose-500" : "text-slate-300"}`} />
                        {formatToman(row.installments.overdueToman)}
                      </span>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {formatNumberFa(row.installments.overdueCount)} قسط
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => setExportFor(row)}
                        title="خروجی آمار و لیست خریداران این بازی (PDF)"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 border border-emerald-200 shadow-xs transition-colors cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>آمار و خروجی PDF</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Game Sales & Customers PDF Export Modal */}
          {exportFor && (
            <GameSalesExportModal
              product={{
                id: exportFor.productId,
                titleFa: exportFor.titleFa,
                titleEn: exportFor.titleEn,
                publisher: { nameFa: exportFor.publisherName },
              }}
              onClose={() => setExportFor(null)}
              panelTitle="پنل اختصاصی ناشران اونیتو"
            />
          )}

          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
            <ShoppingCart className="h-3.5 w-3.5" />
            فقط سفارش‌های پرداخت‌شده محاسبه می‌شوند؛ سفارش‌های لغو/مرجوع حذف شده‌اند.
          </p>
        </>
      )}
    </div>
  );
}

function StatBox({
  label,
  value,
  unit,
  icon,
  hint,
}: {
  label: string;
  value: string;
  unit?: string;
  icon?: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
        {icon}
        {label}
      </div>
      <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
        {value}
        {unit ? <span className="ms-1 text-xs font-normal text-slate-400">{unit}</span> : null}
      </div>
      {hint ? <div className="mt-1 text-[11px] text-slate-400">{hint}</div> : null}
    </div>
  );
}

/** Collection-rate bar (green paid vs amber outstanding). */
function CollectionBar({ stats }: { stats: InstallmentStats }) {
  const paidPct = stats.collectionRatePercent;
  const restPct = Math.max(0, 100 - paidPct);
  return (
    <div className="space-y-1.5">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-amber-100">
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${paidPct}%` }} />
        <div className="h-full bg-amber-200" style={{ width: `${restPct}%` }} />
      </div>
      <div className="flex items-center justify-between text-[10px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          وصول‌شده {formatNumberFa(paidPct)}٪
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
          باقی‌مانده {formatNumberFa(100 - paidPct)}٪
        </span>
      </div>
    </div>
  );
}

/** Report-level installment totals across all products. */
function CollectionSummaryCard({ stats }: { stats: InstallmentStats }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Banknote className="h-4 w-4 text-amber-600" />
          <h2 className="text-sm font-bold text-slate-800">وضعیت اقساط و مطالبات (کل محصولات شما)</h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
          نرخ وصول: {formatNumberFa(stats.collectionRatePercent)}٪
        </span>
      </div>
      <div className="mt-3">
        <CollectionBar stats={stats} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat icon={<CalendarClock className="h-3.5 w-3.5 text-slate-400" />} label="کل اقساط برنامه‌ریزی‌شده" value={formatToman(stats.scheduledToman)} />
        <MiniStat icon={<BadgeCheck className="h-3.5 w-3.5 text-emerald-500" />} label="پرداخت‌شده" value={formatToman(stats.paidToman)} hint={`${formatNumberFa(stats.paidCount)} قسط`} tone="emerald" />
        <MiniStat icon={<Hourglass className="h-3.5 w-3.5 text-amber-500" />} label="باقی‌مانده (در جریان)" value={formatToman(stats.outstandingToman)} hint={`${formatNumberFa(stats.pendingCount)} قسط`} tone="amber" />
        <MiniStat icon={<AlertTriangle className="h-3.5 w-3.5 text-rose-500" />} label="معوق (سررسید گذشته)" value={formatToman(stats.overdueToman)} hint={`${formatNumberFa(stats.overdueCount)} قسط`} tone="rose" />
      </div>
    </div>
  );
}

function MiniStat({
  icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  tone?: "emerald" | "amber" | "rose";
}) {
  const toneCls =
    tone === "emerald"
      ? "text-emerald-700"
      : tone === "amber"
        ? "text-amber-700"
        : tone === "rose"
          ? "text-rose-700"
          : "text-slate-900";
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-medium text-slate-500">
        {icon}
        {label}
      </div>
      <div className={`mt-1 text-sm font-bold tabular-nums ${toneCls}`}>{value}</div>
      {hint ? <div className="text-[10px] text-slate-400">{hint}</div> : null}
    </div>
  );
}
