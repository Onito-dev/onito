"use client";

import React, { useEffect, useState } from "react";
import { Puzzle, ShoppingCart, FileText, Printer } from "lucide-react";
import type { ProductSalesReport, ProductSalesRow } from "@onito/shared-types";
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
            <StatBox label="مجموع اقلام فروخته‌شده" value={formatNumberFa(report.totals.totalQuantity)} unit="عدد" />
            <StatBox label="مجموع فروش" value={formatToman(report.totals.salesToman)} />
            <StatBox
              label="افزونه‌های فروخته‌شده"
              value={formatNumberFa(report.totals.addonsQuantity)}
              unit="عدد"
              icon={<Puzzle className="h-4 w-4 text-violet-500" />}
            />
            <StatBox label="فروش افزونه‌ها" value={formatToman(report.totals.addonsSalesToman)} />
          </div>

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
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-slate-600">
                      {formatNumberFa(row.ordersCount)}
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
}: {
  label: string;
  value: string;
  unit?: string;
  icon?: React.ReactNode;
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
    </div>
  );
}
