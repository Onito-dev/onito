"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Puzzle,
  ShoppingCart,
  ChevronDown,
  Users,
  Search,
  ExternalLink,
  Package,
  FileText,
  CalendarClock,
  BadgeCheck,
  Banknote,
  Hourglass,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import type {
  ProductSalesReport,
  ProductSalesRow,
  InstallmentStats,
} from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatNumberFa,
  formatDateFa,
  statusMeta,
  PAYMENT_STATUS,
} from "@/lib/format";
import { Spinner, ErrorBox, EmptyState, Badge } from "@/components/ui";
import GameSalesExportModal from "@/components/GameSalesExportModal";

/**
 * مجموع خرید به تفکیک محصول با قابلیت باز شدن جزئیات تفکیکی هر افزونه و لیست خریداران
 */
export default function ProductSalesPage() {
  const { api } = useAuth();
  const [report, setReport] = useState<ProductSalesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [exportRow, setExportRow] = useState<ProductSalesRow | null>(null);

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

  const toggleExpand = (productId: string) => {
    setExpandedProductId((prev) => (prev === productId ? null : productId));
    setCustomerSearch("");
  };

  const visibleProducts = (report?.rows ?? []).filter((row) => {
    const query = productSearch.trim().toLocaleLowerCase("fa");
    return !query || [row.titleFa, row.titleEn, row.publisherName].some((value) => value?.toLocaleLowerCase("fa").includes(query));
  });

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6">
      <header>
        <h1 className="text-xl font-bold text-slate-900">گزارش مجموع خرید و آمار محصولات</h1>
        <p className="mt-1 text-xs text-slate-500">
          محصول موردنظر را پیدا کنید و «مشاهده سفارش‌ها» را بزنید. برای مشاهده و ویرایش هر سفارش، آن را باز کنید.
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
          description="پس از ثبت و پرداخت سفارش‌ها، آمار این صفحه به‌روز می‌شود."
        />
      ) : (
        <>
          {/* Totals */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatBox label="مجموع اقلام فروخته‌شده" value={formatNumberFa(report.totals.totalQuantity)} unit="عدد" hint={`${formatNumberFa(report.totals.paidQuantity)} پرداختی + ${formatNumberFa(report.totals.pendingQuantity)} در انتظار پرداخت`} icon={<Package className="h-4 w-4 text-indigo-500" />} />
            <StatBox label="مجموع فروش (واقعی)" value={formatToman(report.totals.salesToman)} hint={report.totals.pendingToman > 0 ? `${formatToman(report.totals.pendingToman)} آن در انتظار پرداخت است` : undefined} icon={<ShoppingCart className="h-4 w-4 text-emerald-500" />} />
            <StatBox
              label="اقلام با افزونه"
              value={formatNumberFa(report.totals.ordersCount > 0 ? report.totals.addonsQuantity : 0)}
              unit="عدد"
              icon={<Puzzle className="h-4 w-4 text-violet-500" />}
            />
            <StatBox label="فروش کل افزونه‌ها" value={formatToman(report.totals.addonsSalesToman)} icon={<Puzzle className="h-4 w-4 text-violet-600" />} />
          </div>

          {/* Cancelled/refunded — reported separately so sales stay honest */}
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

          {/* Installment collection summary across all products */}
          <details className="rounded-xl border border-slate-200 bg-white p-4">
            <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-slate-800 focus-visible:outline-2 focus-visible:outline-indigo-600">آمار اقساط و مطالبات کل محصولات</summary>
            <div className="mt-3"><CollectionSummaryCard stats={report.totals.installments} /></div>
          </details>

          <div className="space-y-2">
            <label htmlFor="product-search" className="block text-sm font-semibold text-slate-800">پیدا کردن محصول</label>
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-slate-400" />
              <input id="product-search" type="search" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="نام محصول یا ناشر…" className="min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 ps-9 pe-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100" />
            </div>
            <p role="status" className="text-xs text-slate-500">{formatNumberFa(visibleProducts.length)} محصول از {formatNumberFa(report.rows.length)} محصول</p>
          </div>

          <section aria-label="فروش به تفکیک محصول" className="space-y-4">
            {visibleProducts.length === 0 && <EmptyState title="محصولی یافت نشد" description="نام محصول یا ناشر دیگری را جستجو کنید." />}
            {visibleProducts.map((row) => {
              const isExpanded = expandedProductId === row.productId;
              const detailsId = `product-details-${row.productId}`;
              return (
                <article key={row.productId} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                  <div className="space-y-4 p-4 sm:p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <h2 className="break-words text-base font-bold text-slate-900">{row.titleFa}</h2>
                        {row.titleEn && <p dir="ltr" className="break-words text-start text-xs text-slate-500">{row.titleEn}</p>}
                        <p className="text-xs text-slate-600">ناشر: {row.publisherName ?? "—"}</p>
                      </div>
                      <button type="button" onClick={() => setExportRow(row)} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-medium text-emerald-700 transition-colors hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
                        <FileText aria-hidden="true" className="h-4 w-4" /> خروجی PDF
                      </button>
                    </div>
                    <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                      <ProductMetric label="فروش کل" value={formatToman(row.salesToman)} />
                      <ProductMetric label="تعداد خرید" value={`${formatNumberFa(row.totalQuantity)} عدد`} hint={`${formatNumberFa(row.paidQuantity)} پرداختی · ${formatNumberFa(row.pendingQuantity)} در انتظار پرداخت`} />
                      <ProductMetric label="سفارش‌ها" value={`${formatNumberFa(row.ordersCount)} سفارش`} hint={`${formatNumberFa(row.paidOrdersCount)} پرداخت‌شده · ${formatNumberFa(row.pendingOrdersCount)} در انتظار`} />
                      <ProductMetric label="افزونه‌های فروخته‌شده" value={`${formatNumberFa(row.addonsQuantity)} عدد`} hint={`در ${formatNumberFa(row.ordersWithAddons)} سفارش`} />
                    </dl>
                    {row.cancelledQuantity > 0 && (
                      <p className="text-xs leading-6 text-rose-700">{formatNumberFa(row.cancelledQuantity)} واحد در {formatNumberFa(row.cancelledOrdersCount)} سفارش لغو یا مرجوع شده است.</p>
                    )}
                    <button type="button" aria-expanded={isExpanded} aria-controls={detailsId} onClick={() => toggleExpand(row.productId)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-indigo-50 px-3 py-2 text-start text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
                      <span>{isExpanded ? "بستن سفارش‌ها و جزئیات" : "مشاهده سفارش‌ها و جزئیات محصول"}</span>
                      <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none ${isExpanded ? "rotate-180" : ""}`} />
                    </button>
                  </div>
                  <div id={detailsId} hidden={!isExpanded}>
                    {isExpanded && (
                      <div className="border-t border-slate-200 bg-slate-50 p-3 sm:p-5">
                        <ProductDetailsPanel row={row} searchTerm={customerSearch} onSearchChange={setCustomerSearch} />
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </section>

          {/* PDF Export Modal */}
          {exportRow && (
            <GameSalesExportModal
              product={{
                id: exportRow.productId,
                titleFa: exportRow.titleFa,
                titleEn: exportRow.titleEn,
                publisher: { nameFa: exportRow.publisherName },
              }}
              onClose={() => setExportRow(null)}
              panelTitle="پنل مدیریت اونیتو"
            />
          )}

          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
            <ShoppingCart className="h-3.5 w-3.5" />
            فقط سفارش‌های پرداخت‌شده (پرداخت کامل یا اقساطی فعال) در این گزارش محاسبه می‌شوند؛ سفارش‌های لغو/مرجوع حذف شده‌اند.
          </p>
        </>
      )}
    </div>
  );
}

interface ProductDetailsPanelProps {
  row: ProductSalesRow;
  searchTerm: string;
  onSearchChange: (v: string) => void;
}

function ProductDetailsPanel({ row, searchTerm, onSearchChange }: ProductDetailsPanelProps) {
  const addons = row.addonsBreakdown || [];
  const orders = row.customerOrders || [];

  const filteredOrders = useMemo(() => {
    if (!searchTerm.trim()) return orders;
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((o) =>
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      (o.customerPhone && o.customerPhone.includes(q)) ||
      (o.city && o.city.toLowerCase().includes(q)) ||
      (o.province && o.province.toLowerCase().includes(q)) ||
      o.addons.some((a) => a.titleFa.toLowerCase().includes(q))
    );
  }, [orders, searchTerm]);

  return (
    <div className="min-w-0 space-y-6">

      {/* Orders are the primary action; financial details follow below. */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-600" />
            <h3 className="text-xs font-bold text-slate-800">
              لیست سفارش‌ها و مشتریان این محصول ({formatNumberFa(orders.length)} سفارش)
            </h3>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute right-3 top-3.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              aria-label="جستجوی سفارش‌های این محصول"
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="جستجو بر اساس نام، تلفن، شهر یا افزونه..."
              className="w-full rounded-lg border border-slate-200 bg-white min-h-11 py-2 pr-8 pl-3 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>
        </div>

        <div className="space-y-3 xl:hidden">
          {filteredOrders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">سفارشی مطابق با جستجو یافت نشد.</p>
          ) : filteredOrders.map((o) => (
            <article key={o.orderId} className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span dir="ltr" className="break-all text-sm font-bold text-slate-900">{o.orderNumber}</span>
                <Badge tone={statusMeta(PAYMENT_STATUS, o.paymentStatus).tone}>{statusMeta(PAYMENT_STATUS, o.paymentStatus).label}</Badge>
              </div>
              <p className="break-words text-sm font-semibold text-slate-900">{o.customerName}</p>
              <dl className="grid grid-cols-2 gap-3">
                <ProductMetric label="تماس" value={o.customerPhone ?? "—"} />
                <ProductMetric label="شهر / استان" value={[o.province, o.city].filter(Boolean).join("، ") || "—"} />
                <ProductMetric label="تعداد" value={`${formatNumberFa(o.quantity)} عدد`} />
                <ProductMetric label="مبلغ ردیف" value={formatToman(o.lineTotalToman)} />
              </dl>
              <div className="flex flex-wrap gap-2 text-xs leading-6 text-violet-700">
                {o.addons.length ? o.addons.map((addon, index) => <span key={index} className="break-words rounded-md bg-violet-50 px-2 py-1">{addon.titleFa}</span>) : <span className="text-slate-500">بدون افزودنی</span>}
              </div>
              <p className="text-xs text-slate-500">تاریخ سفارش: {formatDateFa(o.createdAt)}</p>
              <Link href={`/orders/${o.orderId}`} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
                مشاهده و ویرایش سفارش <ExternalLink aria-hidden="true" className="h-4 w-4" />
              </Link>
            </article>
          ))}
        </div>

        <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm xl:block">
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 text-start font-semibold">سفارش</th>
                <th className="px-3 py-2.5 text-start font-semibold">مشتری</th>
                <th className="px-3 py-2.5 text-start font-semibold">تماس</th>
                <th className="px-3 py-2.5 text-start font-semibold">شهر / استان</th>
                <th className="px-3 py-2.5 text-center font-semibold">تعداد</th>
                <th className="px-3 py-2.5 text-start font-semibold">افزودنی‌های خریداری‌شده</th>
                <th className="px-3 py-2.5 text-start font-semibold">مبلغ ردیف</th>
                <th className="px-3 py-2.5 text-start font-semibold">وضعیت پرداخت</th>
                <th className="px-3 py-2.5 text-start font-semibold">تاریخ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    سفارشی مطابق با جستجو یافت نشد.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o) => (
                  <tr key={o.orderId} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 py-2.5 font-mono font-bold text-indigo-600">
                      <Link
                        href={`/orders/${o.orderId}`}
                        className="inline-flex min-h-11 items-center gap-1 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600"
                        title="مشاهده و ویرایش سفارش"
                      >
                        {o.orderNumber}
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{o.customerName}</td>
                    <td dir="ltr" className="px-3 py-2.5 font-mono text-slate-500 text-start">
                      {o.customerPhone ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {o.city || o.province ? `${o.province ?? ""} ${o.city ?? ""}`.trim() : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums font-bold text-slate-800">
                      {formatNumberFa(o.quantity)}
                    </td>
                    <td className="px-3 py-2.5">
                      {o.addons && o.addons.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {o.addons.map((a, aIdx) => (
                            <span
                              key={aIdx}
                              className="inline-flex items-center gap-1 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 border border-violet-100"
                            >
                              <Puzzle className="h-2.5 w-2.5 text-violet-500" />
                              {a.titleFa}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11px]">بدون افزودنی</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900 tabular-nums">
                      {formatToman(o.lineTotalToman)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={statusMeta(PAYMENT_STATUS, o.paymentStatus).tone}>
                        {statusMeta(PAYMENT_STATUS, o.paymentStatus).label}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-slate-500 text-[11px] whitespace-nowrap">
                      {formatDateFa(o.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <InstallmentsBreakdown row={row} />
      {/* Addon sales breakdown */}
      <div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between mb-3">
          <h3 className="text-xs font-bold text-slate-800 flex items-center gap-2">
            <Puzzle className="h-4 w-4 text-violet-600" />
            تفکیک افزودنی‌های خریداری‌شدهٔ {row.titleFa}
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-500">
              مجموع فروش افزونه‌ها: <strong className="text-violet-700 font-bold">{formatToman(row.addonsSalesToman)}</strong>
            </span>

          </div>
        </div>

        {addons.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-center text-xs text-slate-400">
            برای این محصول افزودنی مجزایی خریداری یا ثبت نشده است.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {addons.map((add, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-violet-100 bg-white p-3.5 shadow-sm space-y-2 hover:border-violet-300 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 text-xs">
                    <Puzzle className="h-3.5 w-3.5 text-violet-500 shrink-0" />
                    <span>{add.titleFa}</span>
                  </div>
                  <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700 whitespace-nowrap">
                    {formatNumberFa(add.quantity)} عدد
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
                  <span className="text-slate-400">مجموع فروش این افزونه:</span>
                  <span className="font-bold text-slate-800 tabular-nums">{formatToman(add.totalSalesToman)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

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
      <div className="mt-1.5 break-words text-xl font-bold tabular-nums text-slate-900">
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
          <h2 className="text-sm font-bold text-slate-800">وضعیت اقساط و مطالبات (کل محصولات)</h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
          نرخ وصول: {formatNumberFa(stats.collectionRatePercent)}٪
        </span>
      </div>
      <div className="mt-3">
        <CollectionBar stats={stats} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MiniStat icon={<CalendarClock className="h-3.5 w-3.5 text-slate-400" />} label="کل اقساط برنامه‌ریزی‌شده" value={formatToman(stats.scheduledToman)} />
        <MiniStat icon={<BadgeCheck className="h-3.5 w-3.5 text-emerald-500" />} label="پرداخت‌شده" value={formatToman(stats.paidToman)} hint={`${formatNumberFa(stats.paidCount)} قسط`} tone="emerald" />
        <MiniStat icon={<Hourglass className="h-3.5 w-3.5 text-amber-500" />} label="باقی‌مانده (در جریان)" value={formatToman(stats.outstandingToman)} hint={`${formatNumberFa(stats.pendingCount)} قسط`} tone="amber" />
        <MiniStat icon={<AlertTriangle className="h-3.5 w-3.5 text-rose-500" />} label="معوق (سررسید گذشته)" value={formatToman(stats.overdueToman)} hint={`${formatNumberFa(stats.overdueCount)} قسط`} tone="rose" />
      </div>
    </div>
  );
}

/** Per-product installment breakdown shown in the expanded row. */
function InstallmentsBreakdown({ row }: { row: ProductSalesRow }) {
  const st = row.installments;
  const hasAny = st.scheduledToman > 0;
  return (
    <div className="rounded-xl border border-amber-100 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Banknote className="h-4 w-4 text-amber-600" />
          <h3 className="text-xs font-bold text-slate-800">اقساط «{row.titleFa}»</h3>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
          نرخ وصول این محصول: {formatNumberFa(st.collectionRatePercent)}٪
        </span>
      </div>
      {!hasAny ? (
        <p className="mt-3 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-center text-[11px] text-slate-400">
          خرید اقساطی ثبت نشده — همهٔ فروش این محصول نقدی بوده است.
        </p>
      ) : (
        <>
          <div className="mt-3">
            <CollectionBar stats={st} />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MiniStat icon={<CalendarClock className="h-3.5 w-3.5 text-slate-400" />} label="کل اقساط" value={formatToman(st.scheduledToman)} />
            <MiniStat icon={<BadgeCheck className="h-3.5 w-3.5 text-emerald-500" />} label="پرداخت‌شده" value={formatToman(st.paidToman)} hint={`${formatNumberFa(st.paidCount)} قسط`} tone="emerald" />
            <MiniStat icon={<Hourglass className="h-3.5 w-3.5 text-amber-500" />} label="باقی‌مانده" value={formatToman(st.outstandingToman)} hint={`${formatNumberFa(st.pendingCount)} قسط`} tone="amber" />
            <MiniStat icon={<AlertTriangle className="h-3.5 w-3.5 text-rose-500" />} label="معوق" value={formatToman(st.overdueToman)} hint={`${formatNumberFa(st.overdueCount)} قسط`} tone="rose" />
          </div>
        </>
      )}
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
    <div className="min-w-0 rounded-lg border border-slate-100 bg-slate-50/60 p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-medium text-slate-500">
        {icon}
        {label}
      </div>
      <div className={`mt-1 break-words text-sm font-bold tabular-nums ${toneCls}`}>{value}</div>
      {hint ? <div className="text-[10px] text-slate-400">{hint}</div> : null}
    </div>
  );
}


function ProductMetric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 p-3">
      <dt className="text-xs leading-5 text-slate-600">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold tabular-nums text-slate-900">{value}</dd>
      {hint && <dd className="mt-1 text-xs leading-5 text-slate-500">{hint}</dd>}
    </div>
  );
}
