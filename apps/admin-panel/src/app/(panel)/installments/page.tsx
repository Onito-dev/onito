"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  ListFilter,
  Minus,
  Package,
  Puzzle,
  Search,
} from "lucide-react";
import type { Paginated } from "@onito/api-client";
import type {
  Product,
  ProductInstallmentReport,
  ProductInstallmentReportRow,
} from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatDateFa, formatNumberFa } from "@/lib/format";
import { Spinner, ErrorBox, EmptyState } from "@/components/ui";

type Report = ProductInstallmentReport;
type Row = ProductInstallmentReportRow;

/** Extra (optional) columns toggled on demand. */
const EXTRA_COLUMNS = [
  { key: "address", label: "آدرس" },
  { key: "phone", label: "تلفن" },
  { key: "addons", label: "افزونه‌ها" },
  { key: "date", label: "تاریخ سفارش" },
  { key: "plan", label: "طرح اقساط" },
  { key: "remaining", label: "باقی‌مانده" },
  { key: "notes", label: "یادداشت" },
] as const;
type ExtraKey = (typeof EXTRA_COLUMNS)[number]["key"];

export default function InstallmentsPage() {
  const { api } = useAuth();

  // ── product picker ────────────────────────────────────────────────
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productSearch, setProductSearch] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [productId, setProductId] = useState<string | null>(null);

  // ── report ────────────────────────────────────────────────────────
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── view options ──────────────────────────────────────────────────
  const [search, setSearch] = useState("");
  const [onlyUnpaid, setOnlyUnpaid] = useState(false);
  const [extras, setExtras] = useState<Set<ExtraKey>>(new Set());
  const [sortDesc, setSortDesc] = useState(true);

  const product = useMemo(
    () => products.find((p) => p.id === productId) ?? null,
    [products, productId]
  );

  // Load products once.
  useEffect(() => {
    let cancelled = false;
    setProductsLoading(true);
    api.products
      .list({ pageSize: 200 })
      .then((res) => {
        if (cancelled) return;
        const paginated = res as unknown as Paginated<Product>;
        setProducts(paginated.data ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت محصولات");
      })
      .finally(() => {
        if (!cancelled) setProductsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  // Load report when a product is picked.
  useEffect(() => {
    if (!productId) {
      setReport(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.reports
      .productInstallments({ productId })
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت گزارش اقساط");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, productId]);

  const filteredRows: Row[] = useMemo(() => {
    if (!report) return [];
    let rows = [...report.rows];
    const q = search.trim();
    if (q) {
      rows = rows.filter(
        (r) =>
          r.customerName.includes(q) ||
          (r.customerPhone ?? "").includes(q) ||
          r.orderNumber.includes(q)
      );
    }
    if (onlyUnpaid) rows = rows.filter((r) => r.paidInstallmentCount < r.installmentCount);
    rows.sort((a, b) =>
      sortDesc
        ? b.createdAt.localeCompare(a.createdAt)
        : a.createdAt.localeCompare(b.createdAt)
    );
    return rows;
  }, [report, search, onlyUnpaid, sortDesc]);

  function toggleExtra(key: ExtraKey) {
    setExtras((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const has = (key: ExtraKey) => extras.has(key);
  const gridTemplate = useMemo(() => {
    // Compact, spreadsheet-like column sizing; chips column flexes.
    return "minmax(160px,1.2fr) 90px 110px 90px 110px minmax(220px,2fr)";
  }, []);

  return (
    <div className="mx-auto max-w-[1400px]">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">اقساط</h1>
        <p className="mt-1 text-xs text-slate-500">
          یک بازی را انتخاب کنید تا لیست همهٔ خریداران و وضعیت اقساطشان را ببینید —
          چسبانِ سبز یعنی قسط پرداخت شده، سفید یعنی پرداخت نشده
        </p>
      </header>

      {/* Product picker */}
      <div className="relative mb-4">
        <button
          type="button"
          onClick={() => setPickerOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-start shadow-sm transition-colors hover:border-indigo-400"
        >
          <span className="flex items-center gap-3">
            {product?.coverUrl ? (
              <img src={product.coverUrl} alt="" className="h-9 w-9 rounded-lg object-cover" />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-500">
                <Package className="h-4 w-4" />
              </span>
            )}
            <span>
              <span className="block text-sm font-bold text-slate-900">
                {product ? product.titleFa : "انتخاب بازی…"}
              </span>
              <span className="block text-[11px] text-slate-400">
                {product
                  ? `${formatToman(product.priceToman)} — برای تغییر کلیک کنید`
                  : "از فهرست محصولات یکی را انتخاب کنید"}
              </span>
            </span>
          </span>
          {pickerOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {pickerOpen ? (
          <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
            <div className="sticky top-0 bg-white pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  autoFocus
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="جستجوی بازی…"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            {productsLoading ? (
              <div className="flex justify-center py-6">
                <Spinner className="h-6 w-6" />
              </div>
            ) : (
              products
                .filter((p) => p.titleFa.includes(productSearch.trim()))
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setProductId(p.id);
                      setPickerOpen(false);
                      setProductSearch("");
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors hover:bg-indigo-50 ${
                      p.id === productId ? "bg-indigo-50" : ""
                    }`}
                  >
                    {p.coverUrl ? (
                      <img src={p.coverUrl} alt="" className="h-8 w-8 rounded-md object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-slate-400">
                        <Package className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <span className="flex-1 truncate text-sm text-slate-800">{p.titleFa}</span>
                    <span className="text-xs tabular-nums text-slate-400">
                      {formatToman(p.priceToman)}
                    </span>
                  </button>
                ))
            )}
          </div>
        ) : null}
      </div>

      {error ? <ErrorBox message={error} /> : null}

      {!productId ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-16 text-center">
          <CalendarClock className="h-10 w-10 text-slate-300" />
          <div className="text-sm font-bold text-slate-600">هنوز بازی انتخاب نشده</div>
          <p className="max-w-sm text-xs text-slate-400">
            برای دیدن لیست خریداران و اقساط، ابتدا یک بازی را از فهرست بالا انتخاب کنید.
          </p>
        </div>
      ) : loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : report ? (
        <>
          {/* Totals bar */}
          <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3 lg:grid-cols-6">
            <TotalCell label="خریداران" value={formatNumberFa(report.totals.buyers)} />
            <TotalCell label="قیمت نهایی کل" value={formatToman(report.totals.finalToman)} tone="slate" />
            <TotalCell label="تخفیف کل" value={formatToman(report.totals.discountToman)} tone="amber" />
            <TotalCell label="اقساط وصول‌شده" value={formatToman(report.totals.paidToman)} tone="green" />
            <TotalCell label="باقی‌مانده" value={formatToman(report.totals.remainingToman)} tone="rose" />
            <TotalCell
              label="اقساط پرداخت‌شده"
              value={`${formatNumberFa(report.totals.stagesPaid)} از ${formatNumberFa(report.totals.stagesTotal)}`}
              tone="green"
            />
          </div>

          {/* Toolbar: search / filter / optional columns */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی نام، تلفن یا شماره سفارش…"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyUnpaid((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                onlyUnpaid
                  ? "border-amber-300 bg-amber-50 text-amber-700"
                  : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
              فقط اقساط پرداخت‌نشده
            </button>
            <button
              type="button"
              onClick={() => setSortDesc((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-50"
            >
              <ListFilter className="h-4 w-4" />
              {sortDesc ? "جدیدترین" : "قدیمی‌ترین"}
            </button>

            {/* Optional columns dropdown */}
            <div className="relative">
              <details className="group">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-50">
                  <LayoutGrid className="h-4 w-4" />
                  ستون‌های اختیاری
                  {extras.size > 0 ? (
                    <span className="rounded-full bg-indigo-100 px-1.5 text-[10px] font-bold text-indigo-700">
                      {formatNumberFa(extras.size)}
                    </span>
                  ) : null}
                </summary>
                <div className="absolute end-0 top-full z-20 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  {EXTRA_COLUMNS.map((c) => (
                    <label
                      key={c.key}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={has(c.key)}
                        onChange={() => toggleExtra(c.key)}
                        className="h-4 w-4 accent-indigo-600"
                      />
                      {c.label}
                    </label>
                  ))}
                </div>
              </details>
            </div>
          </div>

          {/* Spreadsheet */}
          {filteredRows.length === 0 ? (
            <EmptyState
              title="خریداری با اقساط یافت نشد"
              description="این بازی هنوز خرید اقساطی (غیرلغوشده) ندارد یا فیلترها خیلی محدودکننده‌اند."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="min-w-[900px]">
                {/* Header row */}
                <div
                  className="grid items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-bold text-slate-500"
                  style={{ gridTemplateColumns: gridTemplate }}
                >
                  <div>خریدار</div>
                  <div className="text-center">تعداد</div>
                  <div className="text-center">قیمت</div>
                  <div className="text-center">تخفیف</div>
                  <div className="text-center">قیمت نهایی</div>
                  <div className="text-center">اقساط ({has("remaining") ? "" : ""}سبز = پرداخت‌شده)</div>
                </div>

                {filteredRows.map((r) => (
                  <div
                    key={r.orderItemId}
                    className="grid items-center gap-2 border-b border-slate-100 px-3 py-2.5 text-sm transition-colors last:border-b-0 hover:bg-slate-50/60"
                    style={{ gridTemplateColumns: gridTemplate }}
                  >
                    {/* buyer */}
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-900">{r.customerName}</div>
                      <div className="truncate text-[11px] text-slate-400">
                        {r.orderNumber}
                        {has("phone") && r.customerPhone ? ` — ${r.customerPhone}` : ""}
                        {has("date") ? ` — ${formatDateFa(r.createdAt)}` : ""}
                      </div>
                      {has("address") && (r.city || r.province || r.fullAddress) ? (
                        <div className="mt-0.5 truncate text-[11px] text-slate-500">
                          {[r.province, r.city].filter(Boolean).join("، ")}
                          {r.fullAddress ? ` — ${r.fullAddress}` : ""}
                          {r.postalCode ? ` (${r.postalCode})` : ""}
                        </div>
                      ) : null}
                      {has("addons") && r.addons?.length ? (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          <Puzzle className="h-3 w-3 text-violet-500" />
                          {r.addons.map((a) => (
                            <span
                              key={a.titleFa}
                              className="rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] text-violet-700"
                            >
                              {a.titleFa} ×{formatNumberFa(a.quantity)}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {has("notes") && r.customerNotes ? (
                        <div className="mt-0.5 truncate text-[11px] italic text-slate-400">
                          یادداشت: {r.customerNotes}
                        </div>
                      ) : null}
                    </div>

                    {/* qty */}
                    <div className="text-center tabular-nums text-slate-700">
                      {formatNumberFa(r.quantity)}
                    </div>

                    {/* price */}
                    <div className="text-center">
                      <div className="tabular-nums text-slate-700">{formatToman(r.grossToman)}</div>
                      {r.discountToman > 0 ? (
                        <div className="text-[10px] tabular-nums text-amber-600">
                          −{formatToman(r.discountToman)}
                        </div>
                      ) : null}
                      {has("plan") && r.installmentPlanTitle ? (
                        <div className="text-[10px] text-slate-400">{r.installmentPlanTitle}</div>
                      ) : null}
                    </div>

                    {/* discount */}
                    <div className="text-center tabular-nums">
                      {r.discountToman > 0 ? (
                        <span className="font-semibold text-amber-600">
                          {formatToman(r.discountToman)}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </div>

                    {/* final */}
                    <div className="text-center">
                      <div className="font-bold tabular-nums text-slate-900">
                        {formatToman(r.finalToman)}
                      </div>
                      {has("remaining") ? (
                        <div className="text-[10px] tabular-nums text-rose-500">
                          باقی {formatToman(r.remainingToman)}
                        </div>
                      ) : null}
                    </div>

                    {/* installment chips */}
                    <div>
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        {r.stages.map((s) => {
                          const paid = s.status === "paid";
                          return (
                            <span
                              key={s.id}
                              title={
                                (paid ? `پرداخت‌شده — ${formatDateFa(s.paidAt)}` : `سررسید: ${formatDateFa(s.dueAt)}`) +
                                ` — ${formatToman(s.amountToman)}`
                              }
                              className={`inline-flex h-7 min-w-9 items-center justify-center gap-0.5 rounded-lg border text-[11px] font-bold tabular-nums transition-colors ${
                                paid
                                  ? "border-emerald-600 bg-emerald-500 text-white shadow-sm"
                                  : s.status === "overdue"
                                    ? "border-rose-300 bg-white text-rose-600"
                                    : "border-slate-300 bg-white text-slate-500"
                              }`}
                            >
                              {paid ? <Check className="h-3 w-3" /> : null}
                              {formatNumberFa(s.installmentNumber)}
                            </span>
                          );
                        })}
                      </div>
                      <div className="mt-0.5 text-center text-[10px] tabular-nums text-slate-400">
                        {formatToman(r.paidToman)} پرداختی از {formatToman(r.finalToman)}
                      </div>
                    </div>
                  </div>
                ))}

                {/* Footer totals row */}
                <div
                  className="grid items-center gap-2 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-600"
                  style={{ gridTemplateColumns: gridTemplate }}
                >
                  <div>جمع کل ({formatNumberFa(filteredRows.length)} خریدار)</div>
                  <div className="text-center tabular-nums">
                    {formatNumberFa(filteredRows.reduce((s, r) => s + r.quantity, 0))}
                  </div>
                  <div className="text-center tabular-nums">
                    {formatToman(filteredRows.reduce((s, r) => s + r.grossToman, 0))}
                  </div>
                  <div className="text-center tabular-nums text-amber-600">
                    {formatToman(filteredRows.reduce((s, r) => s + r.discountToman, 0))}
                  </div>
                  <div className="text-center tabular-nums">
                    {formatToman(filteredRows.reduce((s, r) => s + r.finalToman, 0))}
                  </div>
                  <div className="text-center tabular-nums text-emerald-600">
                    {formatToman(filteredRows.reduce((s, r) => s + r.paidToman, 0))} وصول‌شده
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Legend */}
          <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-emerald-600 bg-emerald-500 font-bold text-white">
                <Check className="h-3 w-3" />
              </span>
              قسط پرداخت‌شده
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white font-bold text-slate-500">
                ۲
              </span>
              قسط پرداخت‌نشده (سررسید معمول)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-rose-300 bg-white font-bold text-rose-500">
                <Minus className="h-3 w-3" />
              </span>
              سررسید گذشته (معوق)
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}

function TotalCell({
  label,
  value,
  tone = "slate",
}: {
  label: string;
  value: string;
  tone?: "slate" | "green" | "amber" | "rose";
}) {
  const toneCls =
    tone === "green"
      ? "text-emerald-600"
      : tone === "amber"
        ? "text-amber-600"
        : tone === "rose"
          ? "text-rose-600"
          : "text-slate-900";
  return (
    <div>
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
      <div className={`mt-0.5 text-sm font-bold tabular-nums ${toneCls}`}>{value}</div>
    </div>
  );
}
