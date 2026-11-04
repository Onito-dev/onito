"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Plus, Pencil, Puzzle, FileText, Trash2, AlertTriangle, CheckCircle2, Sparkles } from "lucide-react";
import type { Product } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
  statusMeta,
  PRODUCT_STATUS,
  PRODUCT_TYPE,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination, Modal, ghostBtn } from "@/components/ui";
import AddonsManager from "@/components/AddonsManager";
import GameSalesExportModal from "@/components/GameSalesExportModal";

type ProductRow = Product & {
  publisher?: { id: string; nameFa: string; slug: string } | null;
};

const STATUS_OPTIONS = ["", "active", "draft", "archived"];
const TYPE_OPTIONS = [
  "",
  "regular",
  "pre_order",
  "kickstarter",
  "coming_soon",
  "out_of_stock",
];

const PAGE_SIZE = 10;

export default function ProductsPage() {
  const { api, me } = useAuth();
  const router = useRouter();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [productType, setProductType] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<ProductRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const approveProduct = async (id: string) => {
    setApprovingId(id);
    setError(null);
    try {
      await api.products.update(id, { status: "active" });
      if (status && rows.length === 1 && page > 1) setPage(page - 1);
      else fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در تأیید محصول");
    } finally {
      setApprovingId(null);
    }
  };

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.products
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: appliedSearch || undefined,
          status: status || undefined,
          productType: productType || undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<ProductRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(
              err instanceof Error ? err.message : "خطا در دریافت محصولات"
            );
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, appliedSearch, status, productType]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function changeFilter(setter: (v: string) => void) {
    return (e: React.ChangeEvent<HTMLSelectElement>) => {
      setter(e.target.value);
      setPage(1);
    };
  }

  // ── Addons (افزونه‌ها) manager ──
  const [addonsFor, setAddonsFor] = useState<ProductRow | null>(null);

  // ── Sales & Customers PDF Export Modal ──
  const [exportFor, setExportFor] = useState<ProductRow | null>(null);

  // ── Delete product state ──
  const [deleteTarget, setDeleteTarget] = useState<ProductRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.products.remove(deleteTarget.id);
      setDeleteTarget(null);
      if (rows.length === 1 && page > 1) setPage(page - 1);
      else fetchPage(page);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "خطا در حذف/بایگانی محصول");
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">محصولات</h1>
          <p className="mt-1 text-xs text-slate-500">
            مدیریت کاتالوگ محصولات فروشگاه
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {me?.roles.some(role => role === "admin" || role === "super_admin") && (
            <Link href="/products/ai" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-4 py-2 text-sm font-semibold text-violet-700 transition hover:bg-violet-100 focus-visible:outline-2 focus-visible:outline-violet-600">
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              ساخت با هوش مصنوعی
            </Link>
          )}
          <Link
            href="/products/new"
            className="inline-flex items-center justify-center rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-700"
          >
            <Plus className="me-1 h-4 w-4" />
            محصول جدید
          </Link>
        </div>
      </header>

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی عنوان محصول…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </form>

        <select
          value={status}
          onChange={changeFilter(setStatus)}
          aria-label="فیلتر وضعیت"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt ? statusMeta(PRODUCT_STATUS, opt).label : "همه به‌جز بایگانی"}
            </option>
          ))}
        </select>

        <select
          value={productType}
          onChange={changeFilter(setProductType)}
          aria-label="فیلتر نوع"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          {TYPE_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt ? statusMeta(PRODUCT_TYPE, opt).label : "همه انواع"}
            </option>
          ))}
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
          title="محصولی یافت نشد"
          description="با تغییر جستجو یا فیلترها دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">محصول</th>
                  <th className="px-4 py-3 text-start">ناشر</th>
                  <th className="px-4 py-3 text-start">نوع</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">قیمت</th>
                  <th className="px-4 py-3 text-start">تاریخ ایجاد</th>
                  <th className="px-4 py-3 text-start"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50">
                    <td className="max-w-72 px-4 py-3">
                      <div className="truncate font-medium text-slate-900">
                        {row.titleFa}
                      </div>
                      {row.titleEn ? (
                        <div
                          dir="ltr"
                          className="mt-0.5 truncate text-[11px] text-slate-400"
                        >
                          {row.titleEn}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {row.publisher?.nameFa ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={statusMeta(PRODUCT_TYPE, row.productType).tone}>
                        {statusMeta(PRODUCT_TYPE, row.productType).label}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={statusMeta(PRODUCT_STATUS, row.status).tone}>
                        {statusMeta(PRODUCT_STATUS, row.status).label}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-900">
                      {formatToman(row.priceToman)}
                      {row.cashbackPercent != null ? (
                        <span
                          title="کش‌بک اختصاصی این محصول"
                          className="ms-2 inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                        >
                          ٪{formatNumberFa(row.cashbackPercent)} کش‌بک
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {formatDateFa(row.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {row.status === "draft" || row.status === "archived" ? (
                          <button
                            type="button"
                            onClick={() => approveProduct(row.id)}
                            disabled={approvingId === row.id}
                            title={row.status === "archived" ? "خروج از بایگانی و فعال‌سازی محصول" : "تأیید نهایی و فعال‌سازی در سایت"}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 transition-colors hover:bg-emerald-100 border border-emerald-200 shadow-xs cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {approvingId === row.id ? "در حال فعال‌سازی…" : row.status === "archived" ? "خروج از بایگانی" : "تأیید و انتشار"}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => router.push(`/products/${row.id}/edit`)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          ویرایش
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddonsFor(row)}
                          title="مدیریت افزونه‌ها"
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-violet-600 transition-colors hover:bg-violet-50"
                        >
                          <Puzzle className="h-3.5 w-3.5" />
                          افزونه‌ها
                        </button>
                        {row.status !== "archived" && <button
                          type="button"
                          onClick={() => setExportFor(row)}
                          title="خروجی آمار و لیست خریداران (PDF)"
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 transition-colors hover:bg-emerald-100 border border-emerald-200 shadow-xs"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          آمار و PDF
                        </button>}
                        {row.status !== "archived" && <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(row);
                            setDeleteError(null);
                          }}
                          title="حذف و بایگانی محصول"
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 transition-colors hover:bg-rose-100 border border-rose-200 shadow-xs cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          حذف
                        </button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} محصول
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      {/* Game Sales & Customers PDF Export Modal */}
      {exportFor && (
        <GameSalesExportModal
          product={exportFor}
          onClose={() => setExportFor(null)}
          panelTitle="پنل مدیریت اونیتو"
        />
      )}

      {/* Addons manager modal */}
      <Modal
        open={addonsFor !== null}
        onClose={() => setAddonsFor(null)}
        title="مدیریت افزونه‌ها"
        wide
      >
        {addonsFor ? (
          <AddonsManager api={api} productId={addonsFor.id} productTitle={addonsFor.titleFa} />
        ) : null}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        title="تأیید حذف و بایگانی محصول"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-amber-800 border border-amber-200">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold">آیا از حذف محصول «{deleteTarget?.titleFa}» اطمینان دارید؟</p>
              <p className="text-amber-700">
                محصول از فروشگاه، فهرست‌های عادی و گزارش‌های محصول کنار گذاشته می‌شود. سوابق خرید حفظ می‌شود و از فیلتر «بایگانی» می‌توانید آن را بازیابی کنید.
              </p>
            </div>
          </div>

          {deleteError && (
            <p className="rounded-lg bg-red-50 p-2 text-xs text-red-600">{deleteError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={deleteBusy}
              onClick={() => setDeleteTarget(null)}
              className={ghostBtn}
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={deleteBusy}
              onClick={handleDeleteConfirm}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              {deleteBusy ? "در حال انجام…" : "تأیید و حذف محصول"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
