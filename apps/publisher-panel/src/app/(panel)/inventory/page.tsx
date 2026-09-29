"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Package, Search, SlidersHorizontal, X } from "lucide-react";
import type { Inventory } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatNumberFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";

type StockRow = Inventory & {
  titleFa?: string;
  titleEn?: string | null;
  slug?: string;
};

const PAGE_SIZE = 10;

/**
 * Stock for the publisher's OWN games.
 *
 * The backend scopes `/v1/inventory` to the caller's publisher id, so this page
 * can only ever list and adjust the games belonging to the signed-in publisher —
 * there is no client-side filter to get wrong. Until this page existed the only
 * way a publisher could set stock was to ask an admin.
 *
 * A product with NO inventory row yet appears with zero stock: the first
 * positive adjustment creates the row (see InventoryService.adjust).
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

  const [editingId, setEditingId] = useState<string | null>(null);
  const [adjustQty, setAdjustQty] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjusting, setAdjusting] = useState(false);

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

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function startEdit(row: StockRow) {
    setEditingId(row.productId);
    setAdjustQty("");
    setAdjustReason("");
    setError(null);
  }

  async function submitAdjust(row: StockRow) {
    const qty = Number(adjustQty);
    if (!Number.isInteger(qty) || qty === 0) {
      setError("مقدار باید یک عدد صحیح غیرصفر باشد. برای افزودن مثبت و برای کسر منفی وارد کنید.");
      return;
    }
    setAdjusting(true);
    setError(null);
    try {
      await api.inventory.adjust(row.productId, {
        quantity: qty,
        reason: adjustReason.trim() || undefined,
      });
      setEditingId(null);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در تعدیل موجودی");
    } finally {
      setAdjusting(false);
    }
  }

  const statusOf = (row: StockRow) => {
    if (row.availableStock <= 0) return { label: "ناموجود", tone: "red" as const };
    if (row.currentStock <= row.minimumStock) return { label: "کم‌موجودی", tone: "amber" as const };
    return { label: "موجود", tone: "green" as const };
  };

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <Package className="h-5 w-5 text-violet-600" />
          موجودی بازی‌های من
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          موجودی هر بازی را می‌توانید اینجا مشخص کنید. تا وقتی موجودی یک بازی صفر
          باشد، در فروشگاه «ناموجود» نمایش داده می‌شود و قابل سفارش نیست.
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی بازی…"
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
                  <th className="px-4 py-3 text-start">بازی</th>
                  <th className="px-4 py-3 text-start">موجودی</th>
                  <th className="px-4 py-3 text-start">رزرو سفارش‌ها</th>
                  <th className="px-4 py-3 text-start">در دسترس</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start whitespace-nowrap">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const st = statusOf(row);
                  const isEditing = editingId === row.productId;
                  return (
                    <React.Fragment key={row.productId}>
                      <tr className="transition-colors hover:bg-slate-50">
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
                        <td className="px-4 py-3">
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => (isEditing ? setEditingId(null) : startEdit(row))}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                          >
                            {isEditing ? <X className="h-3.5 w-3.5" /> : <SlidersHorizontal className="h-3.5 w-3.5" />}
                            {isEditing ? "انصراف" : "موجودی"}
                          </button>
                        </td>
                      </tr>
                      {isEditing ? (
                        <tr className="bg-violet-50/50">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="number"
                                value={adjustQty}
                                onChange={(e) => setAdjustQty(e.target.value)}
                                placeholder="مقدار (+ افزودن / − کسر)"
                                className="w-48 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                              />
                              <input
                                value={adjustReason}
                                onChange={(e) => setAdjustReason(e.target.value)}
                                placeholder="دلیل (اختیاری)"
                                className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                              />
                              <button
                                type="button"
                                disabled={adjusting}
                                onClick={() => submitAdjust(row)}
                                className="cursor-pointer rounded-lg bg-violet-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-700 disabled:opacity-60"
                              >
                                {adjusting ? "در حال ثبت…" : "ثبت"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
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
    </div>
  );
}
