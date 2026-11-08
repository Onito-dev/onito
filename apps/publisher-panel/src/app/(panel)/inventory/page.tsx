"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Package,
  Search,
  SlidersHorizontal,
  X,
  Download,
  History,
  Layers,
  AlertTriangle,
} from "lucide-react";
import type { Inventory, InventoryTransaction } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatNumberFa, formatDateFa } from "@/lib/format";
import {
  Badge,
  Spinner,
  ErrorBox,
  EmptyState,
  Pagination,
  Modal,
  Field,
  inputCls,
  primaryBtn,
  ghostBtn,
} from "@/components/ui";

type StockRow = Inventory & {
  titleFa?: string;
  titleEn?: string | null;
  slug?: string;
};

type AdjustMode = "delta" | "set";
type Tone = "green" | "amber" | "red" | "blue" | "violet" | "slate";

const PAGE_SIZE = 10;
const FEED_PAGE_SIZE = 15;

/** Ledger kinds written by the order engine + manual adjustments. */
const TX_KIND: Record<string, { label: string; tone: Tone }> = {
  added: { label: "ورود", tone: "green" },
  removed: { label: "خروج", tone: "red" },
  reserved: { label: "رزرو سفارش", tone: "amber" },
  released: { label: "آزادسازی", tone: "slate" },
  sold: { label: "فروش", tone: "blue" },
  manual: { label: "اصلاح دستی", tone: "violet" },
};

function txMeta(kind: string): { label: string; tone: Tone } {
  return TX_KIND[kind] ?? { label: kind, tone: "slate" };
}

function statusOf(row: StockRow): { label: string; tone: Tone } {
  if (row.availableStock <= 0) return { label: "ناموجود", tone: "red" };
  if (row.currentStock <= row.minimumStock) return { label: "کم‌موجودی", tone: "amber" };
  return { label: "موجود", tone: "green" };
}

/**
 * Excel-friendly CSV. The UTF-8 BOM keeps Persian readable when the file is
 * opened directly in Excel; the download is fully client-side (the panel
 * already holds the rows, so no extra endpoint is needed).
 */
function downloadCsv(filename: string, rows: StockRow[]) {
  const header = ["عنوان", "اسلاگ", "موجودی", "رزرو سفارش", "در دسترس", "حد هشدار", "وضعیت"];
  const lines = rows.map((r) =>
    [
      r.titleFa ?? r.productId,
      r.slug ?? "",
      r.currentStock,
      r.reservedStock,
      r.availableStock,
      r.minimumStock,
      statusOf(r).label,
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(",")
  );
  const csv = "\uFEFF" + [header.join(","), ...lines].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Stock for the publisher's OWN games.
 *
 * The backend scopes `/v1/inventory` to the caller's publisher id, so this page
 * can only ever list and adjust the games belonging to the signed-in publisher —
 * there is no client-side filter to get wrong.
 *
 * A product with NO inventory row yet appears with zero stock: the first
 * positive adjustment creates the row (see InventoryService.adjust). Beyond the
 * plain delta adjustment this page offers a stocktake (absolute count), a
 * low-stock threshold, a bulk/batch editor, the movement ledger, and a CSV
 * export of the current view.
 */
export default function PublisherInventoryPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [filter, setFilter] = useState<"" | "low" | "out">("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<StockRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Selection for the bulk editor.
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Single-product adjustment.
  const [adjustTarget, setAdjustTarget] = useState<StockRow | null>(null);
  const [adjMode, setAdjMode] = useState<AdjustMode>("delta");
  const [adjQty, setAdjQty] = useState("");
  const [adjMin, setAdjMin] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [adjBusy, setAdjBusy] = useState(false);
  const [adjError, setAdjError] = useState<string | null>(null);

  // Bulk editor.
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<AdjustMode>("delta");
  const [bulkQty, setBulkQty] = useState("");
  const [bulkMin, setBulkMin] = useState("");
  const [bulkReason, setBulkReason] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  // Per-product ledger.
  const [historyTarget, setHistoryTarget] = useState<StockRow | null>(null);
  const [historyRows, setHistoryRows] = useState<InventoryTransaction[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Whole-warehouse ledger feed.
  const [feedOpen, setFeedOpen] = useState(false);
  const [feedRows, setFeedRows] = useState<InventoryTransaction[]>([]);
  const [feedPage, setFeedPage] = useState(1);
  const [feedTotalPages, setFeedTotalPages] = useState(1);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.inventory
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: appliedSearch || undefined,
          lowStock: filter === "low" ? "true" : undefined,
          outOfStock: filter === "out" ? "true" : undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<StockRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت موجودی");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, appliedSearch, filter]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  // Drop selections that are no longer on screen after a refresh.
  useEffect(() => {
    const ids = new Set(rows.map((r) => r.productId));
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [rows]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function toggleOne(productId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.productId));

  function toggleAll() {
    setSelected((prev) => {
      if (rows.every((r) => prev.has(r.productId))) {
        const next = new Set(prev);
        for (const r of rows) next.delete(r.productId);
        return next;
      }
      const next = new Set(prev);
      for (const r of rows) next.add(r.productId);
      return next;
    });
  }

  // ── Single adjustment ───────────────────────────────────────────────
  function openAdjust(row: StockRow) {
    setAdjustTarget(row);
    setAdjMode("delta");
    setAdjQty("");
    setAdjMin("");
    setAdjReason("");
    setAdjError(null);
  }

  async function submitAdjust() {
    if (!adjustTarget) return;
    const hasQty = adjQty.trim() !== "";
    const hasMin = adjMin.trim() !== "";
    if (!hasQty && !hasMin) {
      setAdjError("مقدار موجودی یا حد هشدار را وارد کنید.");
      return;
    }
    const qty = hasQty ? Number(adjQty) : undefined;
    if (qty !== undefined && !Number.isInteger(qty)) {
      setAdjError("مقدار باید یک عدد صحیح باشد.");
      return;
    }
    if (qty !== undefined && adjMode === "delta" && qty === 0) {
      setAdjError("مقدار در حالت افزودن/کسر باید غیرصفر باشد.");
      return;
    }
    if (qty !== undefined && adjMode === "set" && qty < 0) {
      setAdjError("موجودی نمی‌تواند منفی باشد.");
      return;
    }
    if (hasMin && (!Number.isInteger(Number(adjMin)) || Number(adjMin) < 0)) {
      setAdjError("حد هشدار باید یک عدد صحیح نامنفی باشد.");
      return;
    }
    setAdjBusy(true);
    setAdjError(null);
    try {
      await api.inventory.adjust(adjustTarget.productId, {
        ...(qty !== undefined ? { quantity: qty } : {}),
        mode: adjMode,
        ...(hasMin ? { minimumStock: Number(adjMin) } : {}),
        reason: adjReason.trim() || undefined,
      });
      setAdjustTarget(null);
      setNotice(`موجودی «${adjustTarget.titleFa ?? "محصول"}» به‌روزرسانی شد.`);
      fetchPage(page);
    } catch (err) {
      setAdjError(err instanceof Error ? err.message : "خطا در تعدیل موجودی");
    } finally {
      setAdjBusy(false);
    }
  }

  // ── Bulk adjustment ─────────────────────────────────────────────────
  function openBulk() {
    setBulkMode("delta");
    setBulkQty("");
    setBulkMin("");
    setBulkReason("");
    setBulkError(null);
    setBulkOpen(true);
  }

  async function submitBulk() {
    const ids = [...selected];
    if (ids.length === 0) return;
    const hasQty = bulkQty.trim() !== "";
    const hasMin = bulkMin.trim() !== "";
    if (!hasQty && !hasMin) {
      setBulkError("مقدار موجودی یا حد هشدار را وارد کنید.");
      return;
    }
    const qty = hasQty ? Number(bulkQty) : undefined;
    if (qty !== undefined && !Number.isInteger(qty)) {
      setBulkError("مقدار باید یک عدد صحیح باشد.");
      return;
    }
    if (qty !== undefined && bulkMode === "delta" && qty === 0) {
      setBulkError("مقدار در حالت افزودن/کسر باید غیرصفر باشد.");
      return;
    }
    if (qty !== undefined && bulkMode === "set" && qty < 0) {
      setBulkError("موجودی نمی‌تواند منفی باشد.");
      return;
    }
    if (hasMin && (!Number.isInteger(Number(bulkMin)) || Number(bulkMin) < 0)) {
      setBulkError("حد هشدار باید یک عدد صحیح نامنفی باشد.");
      return;
    }
    setBulkBusy(true);
    setBulkError(null);
    try {
      const res = await api.inventory.bulkAdjust({
        items: ids.map((productId) => ({
          productId,
          ...(qty !== undefined ? { quantity: qty } : {}),
          mode: bulkMode,
          ...(hasMin ? { minimumStock: Number(bulkMin) } : {}),
          reason: bulkReason.trim() || undefined,
        })),
      });
      setBulkOpen(false);
      setSelected(new Set());
      setNotice(`موجودی ${formatNumberFa(res?.updated ?? ids.length)} محصول به‌روزرسانی شد.`);
      fetchPage(page);
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : "خطا در ویرایش گروهی");
    } finally {
      setBulkBusy(false);
    }
  }

  // ── Ledgers ─────────────────────────────────────────────────────────
  const openHistory = useCallback(
    async (row: StockRow) => {
      setHistoryTarget(row);
      setHistoryRows([]);
      setHistoryError(null);
      setHistoryLoading(true);
      try {
        const res = (await api.inventory.get(row.productId)) as unknown as {
          transactions?: InventoryTransaction[];
        };
        setHistoryRows(res.transactions ?? []);
      } catch (err) {
        setHistoryError(err instanceof Error ? err.message : "خطا در دریافت تاریخچه");
      } finally {
        setHistoryLoading(false);
      }
    },
    [api]
  );

  const fetchFeed = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setFeedLoading(true);
      setFeedError(null);
      api.inventory
        .transactions({ page: targetPage, pageSize: FEED_PAGE_SIZE })
        .then((res) => {
          const paginated = res as unknown as Paginated<InventoryTransaction>;
          if (cancelled) return;
          setFeedRows(paginated.data ?? []);
          setFeedTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setFeedError(err instanceof Error ? err.message : "خطا در دریافت گردش انبار");
        })
        .finally(() => {
          if (!cancelled) setFeedLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api]
  );

  useEffect(() => {
    if (!feedOpen) return;
    return fetchFeed(feedPage);
  }, [feedOpen, feedPage, fetchFeed]);

  // ── CSV export (all pages matching the current filters) ─────────────
  async function exportCsv() {
    setExporting(true);
    setError(null);
    try {
      const all: StockRow[] = [];
      let p = 1;
      // The API caps pageSize at 100; walk pages until the catalog is covered.
      for (;;) {
        const res = (await api.inventory.list({
          page: p,
          pageSize: 100,
          search: appliedSearch || undefined,
          lowStock: filter === "low" ? "true" : undefined,
          outOfStock: filter === "out" ? "true" : undefined,
        })) as unknown as Paginated<StockRow>;
        all.push(...(res.data ?? []));
        if (p >= (res.totalPages ?? 1) || all.length >= (res.total ?? all.length)) break;
        p += 1;
        if (p > 100) break; // hard stop
      }
      if (all.length === 0) {
        setNotice("موردی برای خروجی گرفتن وجود ندارد.");
        return;
      }
      const stamp = new Intl.DateTimeFormat("en-CA").format(new Date());
      downloadCsv(`inventory-${stamp}.csv`, all);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در تهیه خروجی CSV");
    } finally {
      setExporting(false);
    }
  }

  const selectedCount = selected.size;

  const modalTitle = useMemo(
    () => adjustTarget?.titleFa ?? adjustTarget?.productId ?? "",
    [adjustTarget]
  );

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Package className="h-5 w-5 text-violet-600" />
            مدیریت انبار من
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            ورود و خروج کالا، انبارگردانی، حد هشدار و گردش موجودی محصولات خود را مدیریت کنید.
            موجودی ثبت‌شده با رزرو و فروش سفارش‌ها به‌روز می‌شود.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFeedPage(1);
              setFeedOpen(true);
            }}
            className={ghostBtn}
          >
            <History className="me-1 h-4 w-4" />
            گردش انبار
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={exporting || loading}
            className={ghostBtn}
          >
            <Download className="me-1 h-4 w-4" />
            {exporting ? "در حال تهیه…" : "خروجی CSV"}
          </button>
        </div>
      </header>

      {notice ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded p-1 text-emerald-600 hover:bg-emerald-100"
            aria-label="بستن"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی بازی…"
            aria-label="جستجوی محصول در انبار"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
          />
        </form>

        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as "" | "low" | "out");
            setPage(1);
          }}
          aria-label="فیلتر وضعیت موجودی"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-violet-500"
        >
          <option value="">همه بازی‌ها</option>
          <option value="low">کم‌موجودی</option>
          <option value="out">ناموجود</option>
        </select>
      </div>

      {selectedCount > 0 ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3">
          <span className="text-sm font-medium text-violet-800">
            <Layers className="me-1 inline h-4 w-4" />
            {formatNumberFa(selectedCount)} محصول انتخاب شده است
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100"
            >
              پاک کردن انتخاب
            </button>
            <button type="button" onClick={openBulk} className={primaryBtn}>
              ویرایش گروهی
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="بازی‌ای یافت نشد"
          description="با تغییر جستجو یا فیلترها دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="w-10 px-4 py-3 text-start">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="انتخاب همه"
                      className="h-4 w-4 cursor-pointer accent-violet-600"
                    />
                  </th>
                  <th className="px-4 py-3 text-start">بازی</th>
                  <th className="px-4 py-3 text-start">موجودی</th>
                  <th className="px-4 py-3 text-start">رزرو سفارش‌ها</th>
                  <th className="px-4 py-3 text-start">در دسترس</th>
                  <th className="px-4 py-3 text-start">حد هشدار</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start whitespace-nowrap">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const st = statusOf(row);
                  const isChecked = selected.has(row.productId);
                  return (
                    <tr
                      key={row.productId}
                      className={`transition-colors hover:bg-slate-50 ${
                        isChecked ? "bg-violet-50/40" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleOne(row.productId)}
                          aria-label={`انتخاب ${row.titleFa ?? row.productId}`}
                          className="h-4 w-4 cursor-pointer accent-violet-600"
                        />
                      </td>
                      <td className="max-w-64 px-4 py-3">
                        <div className="truncate font-medium text-slate-900">
                          {row.titleFa ?? row.productId}
                        </div>
                        <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">
                          {row.slug}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-800">
                        {formatNumberFa(row.currentStock)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-500">
                        {formatNumberFa(row.reservedStock)}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-bold text-slate-900">
                        {formatNumberFa(row.availableStock)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-500">
                        {formatNumberFa(row.minimumStock)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openAdjust(row)}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            موجودی
                          </button>
                          <button
                            type="button"
                            onClick={() => openHistory(row)}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-violet-600 transition-colors hover:bg-violet-50"
                          >
                            <History className="h-3.5 w-3.5" />
                            تاریخچه
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} بازی
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      {/* ── Single-product adjustment ── */}
      <Modal
        open={adjustTarget !== null}
        onClose={() => !adjBusy && setAdjustTarget(null)}
        title={`ویرایش موجودی — ${modalTitle}`}
      >
        <div className="space-y-4">
          <ModePicker value={adjMode} onChange={setAdjMode} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={adjMode === "set" ? "موجودی شمارش‌شده" : "مقدار (+ افزودن / − کسر)"}>
              <input
                type="number"
                value={adjQty}
                onChange={(e) => setAdjQty(e.target.value)}
                placeholder={adjMode === "set" ? "مثلاً 25" : "مثلاً 10 یا 10-"}
                className={inputCls}
              />
            </Field>
            <Field label="حد هشدار کم‌موجودی (اختیاری)">
              <input
                type="number"
                min={0}
                value={adjMin}
                onChange={(e) => setAdjMin(e.target.value)}
                placeholder="مثلاً 5"
                className={inputCls}
              />
            </Field>
          </div>

          <Field label="دلیل (اختیاری)">
            <input
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="مثلاً موجودی اولیه انبار"
              className={inputCls}
            />
          </Field>

          {adjustTarget ? (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              موجودی فعلی: {formatNumberFa(adjustTarget.currentStock)} — رزروشده:{" "}
              {formatNumberFa(adjustTarget.reservedStock)} — در دسترس:{" "}
              {formatNumberFa(adjustTarget.availableStock)}
            </p>
          ) : null}

          {adjError ? <ErrorBox message={adjError} /> : null}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={adjBusy}
              onClick={() => setAdjustTarget(null)}
              className={ghostBtn}
            >
              انصراف
            </button>
            <button type="button" disabled={adjBusy} onClick={submitAdjust} className={primaryBtn}>
              {adjBusy ? "در حال ثبت…" : "ثبت"}
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Bulk editor ── */}
      <Modal
        open={bulkOpen}
        onClose={() => !bulkBusy && setBulkOpen(false)}
        title={`ویرایش گروهی ${formatNumberFa(selectedCount)} محصول`}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-800">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <p className="text-xs">
              این تغییر برای همهٔ محصولات انتخاب‌شده اعمال می‌شود. اگر فقط می‌خواهید
              «حد هشدار» را تنظیم کنید، مقدار موجودی را خالی بگذارید.
            </p>
          </div>

          <ModePicker value={bulkMode} onChange={setBulkMode} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={bulkMode === "set" ? "موجودی شمارش‌شده" : "مقدار (+ افزودن / − کسر)"}>
              <input
                type="number"
                value={bulkQty}
                onChange={(e) => setBulkQty(e.target.value)}
                placeholder={bulkMode === "set" ? "مثلاً 25" : "مثلاً 10 یا 10-"}
                className={inputCls}
              />
            </Field>
            <Field label="حد هشدار کم‌موجودی (اختیاری)">
              <input
                type="number"
                min={0}
                value={bulkMin}
                onChange={(e) => setBulkMin(e.target.value)}
                placeholder="مثلاً 5"
                className={inputCls}
              />
            </Field>
          </div>

          <Field label="دلیل (اختیاری)">
            <input
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              placeholder="مثلاً ورود محموله جدید"
              className={inputCls}
            />
          </Field>

          {bulkError ? <ErrorBox message={bulkError} /> : null}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setBulkOpen(false)}
              className={ghostBtn}
            >
              انصراف
            </button>
            <button type="button" disabled={bulkBusy} onClick={submitBulk} className={primaryBtn}>
              {bulkBusy ? "در حال ثبت…" : "اعمال روی همه"}
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Per-product ledger ── */}
      <Modal
        open={historyTarget !== null}
        onClose={() => setHistoryTarget(null)}
        title={`تاریخچهٔ موجودی — ${historyTarget?.titleFa ?? ""}`}
        wide
      >
        <LedgerTable
          rows={historyRows}
          loading={historyLoading}
          error={historyError}
        />
      </Modal>

      {/* ── Whole-warehouse ledger feed ── */}
      <Modal
        open={feedOpen}
        onClose={() => setFeedOpen(false)}
        title="گردش انبار (آخرین تراکنش‌ها)"
        wide
      >
        <LedgerTable rows={feedRows} loading={feedLoading} error={feedError} showProduct />
        <Pagination page={feedPage} totalPages={feedTotalPages} onChange={setFeedPage} />
      </Modal>
    </div>
  );
}

function ModePicker({
  value,
  onChange,
}: {
  value: AdjustMode;
  onChange: (m: AdjustMode) => void;
}) {
  const options: { value: AdjustMode; label: string; hint: string }[] = [
    { value: "delta", label: "افزودن / کسر", hint: "مقدار را نسبت به موجودی فعلی کم یا زیاد می‌کند" },
    { value: "set", label: "ثبت موجودی (انبارگردانی)", hint: "مقدار را دقیقاً برابر عدد واردشده می‌کند" },
  ];
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`rounded-xl border px-3 py-2.5 text-start transition-colors ${
            value === opt.value
              ? "border-violet-500 bg-violet-50 ring-1 ring-violet-200"
              : "border-slate-200 bg-white hover:bg-slate-50"
          }`}
        >
          <span className="block text-sm font-semibold text-slate-800">{opt.label}</span>
          <span className="mt-0.5 block text-[11px] text-slate-500">{opt.hint}</span>
        </button>
      ))}
    </div>
  );
}

function LedgerTable({
  rows,
  loading,
  error,
  showProduct = false,
}: {
  rows: InventoryTransaction[];
  loading: boolean;
  error: string | null;
  showProduct?: boolean;
}) {
  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }
  if (error) return <ErrorBox message={error} />;
  if (rows.length === 0) {
    return <EmptyState title="تراکنشی ثبت نشده است" description="هنوز هیچ تغییر موجودی‌ای رخ نداده است." />;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
            {showProduct ? <th className="px-4 py-3 text-start">بازی</th> : null}
            <th className="px-4 py-3 text-start">نوع</th>
            <th className="px-4 py-3 text-start">مقدار</th>
            <th className="px-4 py-3 text-start">توضیح</th>
            <th className="px-4 py-3 text-start">تاریخ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((tx) => {
            const meta = txMeta(tx.kind);
            const product = (tx as unknown as { product?: { product?: { titleFa?: string } } })
              .product?.product;
            return (
              <tr key={tx.id}>
                {showProduct ? (
                  <td className="max-w-52 truncate px-4 py-3 text-slate-700">
                    {product?.titleFa ?? "—"}
                  </td>
                ) : null}
                <td className="px-4 py-3">
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </td>
                <td
                  className={`px-4 py-3 tabular-nums font-medium ${
                    tx.quantity > 0 ? "text-emerald-700" : tx.quantity < 0 ? "text-rose-700" : "text-slate-500"
                  }`}
                  dir="ltr"
                >
                  {tx.quantity > 0 ? `+${formatNumberFa(tx.quantity)}` : formatNumberFa(tx.quantity)}
                </td>
                <td className="px-4 py-3 text-slate-500">{tx.reason ?? "—"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                  {formatDateFa(tx.createdAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
