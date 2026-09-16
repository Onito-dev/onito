"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Puzzle,
  ShoppingCart,
  ChevronDown,
  ChevronUp,
  Users,
  Search,
  ExternalLink,
  Package,
  MapPin,
  Phone,
  Calendar,
  FileText,
  Printer,
  Clock,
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
  ORDER_STATUS,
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

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-xl font-bold text-slate-900">گزارش مجموع خرید و آمار محصولات</h1>
        <p className="mt-1 text-xs text-slate-500">
          تعداد کل خریداری‌شدهٔ هر محصول از سفارش‌های پرداخت‌شده — با کلیک روی هر محصول، تفکیک افزودنی‌ها و لیست مشتریان را مشاهده کنید.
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
          <CollectionSummaryCard stats={report.totals.installments} />

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">محصول (جهت مشاهده جزییات کلیک کنید)</th>
                  <th className="px-4 py-3 text-start">ناشر</th>
                  <th className="px-4 py-3 text-start">تعداد خرید</th>
                  <th className="px-4 py-3 text-start">سفارش‌ها</th>
                  <th className="px-4 py-3 text-start">سفارش‌های با افزونه</th>
                  <th className="px-4 py-3 text-start">افزونه‌های فروخته‌شده</th>
                  <th className="px-4 py-3 text-start">فروش کل</th>
                  <th className="px-4 py-3 text-start">اقساط پرداخت‌شده</th>
                  <th className="px-4 py-3 text-start">اقساط باقی‌مانده</th>
                  <th className="px-4 py-3 text-start">اقساط معوق</th>
                  <th className="px-4 py-3 text-start">واحدهای لغوشده</th>
                  <th className="px-3 py-3 text-center">جزئیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rows.map((row: ProductSalesRow) => {
                  const isExpanded = expandedProductId === row.productId;
                  return (
                    <React.Fragment key={row.productId}>
                      <tr
                        onClick={() => toggleExpand(row.productId)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded ? "bg-indigo-50/50 hover:bg-indigo-50" : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="max-w-64 px-4 py-3.5">
                          <div className="font-semibold text-slate-900 flex items-center gap-2">
                            <span>{row.titleFa}</span>
                            {row.addonsQuantity > 0 && (
                              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                                {formatNumberFa(row.addonsQuantity)} افزونه
                              </span>
                            )}
                          </div>
                          {row.titleEn ? (
                            <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">
                              {row.titleEn}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">{row.publisherName ?? "—"}</td>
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
                        <td className="px-4 py-3.5 tabular-nums text-violet-700 font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            <Puzzle className="h-3.5 w-3.5" />
                            {formatNumberFa(row.ordersWithAddons)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 tabular-nums font-semibold text-slate-700">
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
                        <td className="px-3 py-3.5 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExportRow(row);
                              }}
                              title="خروجی آمار و لیست خریداران (PDF)"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors shadow-xs"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              <span>خروجی PDF</span>
                            </button>
                            <button
                              type="button"
                              aria-label="نمایش جزییات"
                              className={`rounded-lg p-1.5 transition-transform ${
                                isExpanded ? "bg-indigo-100 text-indigo-700 rotate-180" : "hover:bg-slate-200 text-slate-500"
                              }`}
                            >
                              <ChevronDown className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Details Row */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={11} className="bg-slate-50/75 p-5 border-b border-slate-200">
                            <ProductDetailsPanel
                              row={row}
                              searchTerm={customerSearch}
                              onSearchChange={setCustomerSearch}
                              onExportPdf={() => setExportRow(row)}
                            />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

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
  onExportPdf?: () => void;
}

function ProductDetailsPanel({ row, searchTerm, onSearchChange, onExportPdf }: ProductDetailsPanelProps) {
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
    <div className="space-y-6">
      {/* ── 0. Installment collection for this product ── */}
      <InstallmentsBreakdown row={row} />

      {/* ── 1. Addons Breakdown Cards ── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold text-slate-800 flex items-center gap-2">
            <Puzzle className="h-4 w-4 text-violet-600" />
            تفکیک افزودنی‌های خریداری‌شدهٔ {row.titleFa}
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-500">
              مجموع فروش افزونه‌ها: <strong className="text-violet-700 font-bold">{formatToman(row.addonsSalesToman)}</strong>
            </span>
            {onExportPdf && (
              <button
                type="button"
                onClick={onExportPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700 shadow-xs transition-all"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>خروجی و چاپ PDF این محصول</span>
              </button>
            )}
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

      {/* ── 2. Customers & Orders Table ── */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-600" />
            <h3 className="text-xs font-bold text-slate-800">
              لیست سفارش‌ها و مشتریان این محصول ({formatNumberFa(orders.length)} سفارش)
            </h3>
          </div>

          {/* Search Box */}
          <div className="relative w-72">
            <Search className="absolute right-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="جستجو بر اساس نام، تلفن، شهر یا افزونه..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-8 pl-3 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm max-h-96 overflow-y-auto">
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
                        className="inline-flex items-center gap-1 hover:underline"
                        title="مشاهده جزییات سفارش"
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
          <h2 className="text-sm font-bold text-slate-800">وضعیت اقساط و مطالبات (کل محصولات)</h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
          نرخ وصول: {formatNumberFa(stats.collectionRatePercent)}٪
        </span>
      </div>
      <div className="mt-3">
        <CollectionBar stats={stats} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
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
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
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

