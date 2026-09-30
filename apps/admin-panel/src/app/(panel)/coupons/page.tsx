"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, Plus, Pencil, Trash2, Percent, Hash, Globe, Store } from "lucide-react";
import type { Coupon, CouponAppliesTo } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatDateFa, formatNumberFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";
import CouponForm from "@/components/CouponForm";

const PAGE_SIZE = 10;

const APPLIES_LABELS: Record<CouponAppliesTo, string> = {
  product: "آماده",
  preorder: "پیش‌خرید",
  installment: "اقساط",
};

export default function CouponsPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState<"" | "public" | "publisher">("");
  const [statusFilter, setStatusFilter] = useState<"" | "true" | "false">("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<Coupon[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.coupons
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: appliedSearch || undefined,
          isActive: statusFilter || undefined,
          owner: ownerFilter || undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<Coupon>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت کدهای تخفیف");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, appliedSearch, ownerFilter, statusFilter]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
    setError(null);
  }

  function openEdit(coupon: Coupon) {
    setEditing(coupon);
    setFormOpen(true);
    setError(null);
  }

  async function deactivate(id: string) {
    const confirmed = window.confirm("آیا از غیرفعال‌سازی این کد تخفیف مطمئن هستید؟");
    if (!confirmed) return;
    setDeactivatingId(id);
    setError(null);
    try {
      await api.coupons.remove(id);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در غیرفعال‌سازی");
    } finally {
      setDeactivatingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">کدهای تخفیف</h1>
          <p className="mt-1 text-xs text-slate-500">
            کد عمومی بسازید یا کد را به یک ناشر اختصاص دهید؛ نوع، سقف استفاده و محدودیت‌ها را
            خودتان تعیین می‌کنید.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          کد جدید
        </button>
      </header>

      <CouponForm
        open={formOpen}
        editing={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => fetchPage(page)}
      />

      {error ? <ErrorBox message={error} /> : null}

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی کد تخفیف…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </form>
        <select
          value={ownerFilter}
          onChange={(e) => {
            setPage(1);
            setOwnerFilter(e.target.value as "" | "public" | "publisher");
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">همهٔ کدها</option>
          <option value="public">فقط کدهای عمومی</option>
          <option value="publisher">فقط کدهای ناشران</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as "" | "true" | "false");
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">همهٔ وضعیت‌ها</option>
          <option value="true">فعال</option>
          <option value="false">غیرفعال</option>
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="کد تخفیفی یافت نشد"
          description="با تغییر جستجو دوباره تلاش کنید یا کد جدیدی بسازید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">کد</th>
                  <th className="px-4 py-3 text-start">مقدار</th>
                  <th className="px-4 py-3 text-start">مالک</th>
                  <th className="px-4 py-3 text-start">اعمال روی</th>
                  <th className="px-4 py-3 text-start">استفاده</th>
                  <th className="px-4 py-3 text-start">سقف هر نفر</th>
                  <th className="px-4 py-3 text-start">انقضا</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const appliesTo = row.appliesTo?.length
                    ? row.appliesTo
                    : (["product", "preorder", "installment"] as CouponAppliesTo[]);
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-700">
                        {row.code}
                        {row.restrictions?.length ? (
                          <span className="ms-2 rounded bg-slate-100 px-1.5 py-0.5 font-sans text-[10px] text-slate-500">
                            {formatNumberFa(row.restrictions.length)} محدودیت
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums text-slate-900">
                        {row.kind === "percentage" ? (
                          <span className="inline-flex items-center gap-1">
                            <Percent className="h-3.5 w-3.5" />
                            {row.value}٪
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Hash className="h-3.5 w-3.5" />
                            {formatToman(row.value)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {row.publisherId ? (
                          <span className="inline-flex items-center gap-1 text-slate-700">
                            <Store className="h-3.5 w-3.5 text-slate-400" />
                            {row.publisher?.nameFa ?? "ناشر"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-700">
                            <Globe className="h-3.5 w-3.5 text-emerald-500" />
                            عمومی
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {appliesTo.map((key) => (
                            <span
                              key={key}
                              className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700"
                            >
                              {APPLIES_LABELS[key]}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">
                        {formatNumberFa(row.usageCount)}
                        {row.usageLimit ? ` / ${formatNumberFa(row.usageLimit)}` : " / ∞"}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">
                        {row.perCustomerLimit ? formatNumberFa(row.perCustomerLimit) : "∞"}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDateFa(row.expiresAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={row.isActive ? "green" : "slate"}>
                          {row.isActive ? "فعال" : "غیرفعال"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            ویرایش
                          </button>
                          {row.isActive ? (
                            <button
                              type="button"
                              disabled={deactivatingId === row.id}
                              onClick={() => deactivate(row.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              غیرفعال
                            </button>
                          ) : null}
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
              مجموع: {formatNumberFa(total)} کد تخفیف
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
