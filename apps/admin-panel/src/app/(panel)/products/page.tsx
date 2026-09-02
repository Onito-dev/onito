"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, Plus, Pencil } from "lucide-react";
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
import { Badge, Spinner, ErrorBox, EmptyState, Pagination, Modal, Field, inputCls, primaryBtn, ghostBtn } from "@/components/ui";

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
  const { api } = useAuth();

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

  // ── Create / edit product form ──
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [form, setForm] = useState({
    titleFa: "",
    titleEn: "",
    slug: "",
    priceToman: "",
    originalPriceToman: "",
    status: "draft",
    productType: "regular",
    publisherId: "",
  });
  const [publishers, setPublishers] = useState<{ id: string; nameFa: string }[]>([]);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = useCallback(() => {
    setEditing(null);
    setForm({ titleFa: "", titleEn: "", slug: "", priceToman: "", originalPriceToman: "", status: "draft", productType: "regular", publisherId: "" });
    setFormError(null);
    setFormOpen(true);
    if (!publishers.length) {
      api.publishers
        .list({ pageSize: 100 })
        .then((res) => {
          const pag = res as unknown as { data?: { id: string; nameFa: string }[] };
          setPublishers(pag.data ?? []);
        })
        .catch(() => undefined);
    }
  }, [api, publishers.length]);

  const openEdit = useCallback((row: ProductRow) => {
    setEditing(row);
    setForm({
      titleFa: row.titleFa ?? "",
      titleEn: row.titleEn ?? "",
      slug: row.slug ?? "",
      priceToman: row.priceToman ? String(row.priceToman) : "",
      originalPriceToman: row.originalPriceToman ? String(row.originalPriceToman) : "",
      status: row.status ?? "draft",
      productType: row.productType ?? "regular",
      publisherId: row.publisher?.id ?? row.publisherId ?? "",
    });
    setFormError(null);
    setFormOpen(true);
  }, []);

  const submitForm = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!form.titleFa.trim()) return;
      setFormBusy(true);
      setFormError(null);
      const body: Record<string, unknown> = {
        titleFa: form.titleFa.trim(),
        ...(form.titleEn.trim() ? { titleEn: form.titleEn.trim() } : {}),
        ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
        ...(form.priceToman ? { priceToman: Number(form.priceToman) } : {}),
        ...(form.originalPriceToman ? { originalPriceToman: Number(form.originalPriceToman) } : {}),
        status: form.status,
        productType: form.productType,
        ...(!editing && form.publisherId ? { publisherId: form.publisherId } : {}),
      };
      try {
        if (editing) {
          await api.products.update(editing.id, body);
        } else {
          await api.products.create(body);
        }
        setFormOpen(false);
        fetchPage(page);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : "خطا در ذخیرهٔ محصول");
      } finally {
        setFormBusy(false);
      }
    },
    [api, editing, form, fetchPage, page]
  );

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">محصولات</h1>
          <p className="mt-1 text-xs text-slate-500">
            مدیریت کاتالوگ محصولات فروشگاه
          </p>
        </div>
        <button type="button" onClick={openCreate} className={primaryBtn}>
          <Plus className="me-1 h-4 w-4" />
          محصول جدید
        </button>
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
              {opt ? statusMeta(PRODUCT_STATUS, opt).label : "همه وضعیت‌ها"}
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
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {formatDateFa(row.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        ویرایش
                      </button>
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

      {/* Create / edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `ویرایش «${editing.titleFa}»` : "محصول جدید"}
        wide
      >
        <form onSubmit={submitForm} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="عنوان فارسی *">
              <input className={inputCls} value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} required />
            </Field>
            <Field label="عنوان انگلیسی">
              <input dir="ltr" className={inputCls} value={form.titleEn} onChange={(e) => setForm({ ...form, titleEn: e.target.value })} />
            </Field>
            <Field label="اسلاگ (شناسهٔ URL)">
              <input dir="ltr" className={inputCls} value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="my-board-game" />
            </Field>
            {!editing ? (
              <Field label="ناشر *">
                <select className={inputCls} value={form.publisherId} onChange={(e) => setForm({ ...form, publisherId: e.target.value })} required>
                  <option value="">انتخاب ناشر…</option>
                  {publishers.map((p) => (
                    <option key={p.id} value={p.id}>{p.nameFa}</option>
                  ))}
                </select>
              </Field>
            ) : null}
            <Field label="قیمت (تومان)">
              <input type="number" min={0} className={inputCls} value={form.priceToman} onChange={(e) => setForm({ ...form, priceToman: e.target.value })} />
            </Field>
            <Field label="قیمت قبل از تخفیف (تومان)">
              <input type="number" min={0} className={inputCls} value={form.originalPriceToman} onChange={(e) => setForm({ ...form, originalPriceToman: e.target.value })} />
            </Field>
            <Field label="نوع محصول">
              <select className={inputCls} value={form.productType} onChange={(e) => setForm({ ...form, productType: e.target.value })}>
                {TYPE_OPTIONS.filter(Boolean).map((opt) => (
                  <option key={opt} value={opt}>{statusMeta(PRODUCT_TYPE, opt).label}</option>
                ))}
              </select>
            </Field>
            <Field label="وضعیت">
              <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {STATUS_OPTIONS.filter(Boolean).map((opt) => (
                  <option key={opt} value={opt}>{statusMeta(PRODUCT_STATUS, opt).label}</option>
                ))}
              </select>
            </Field>
          </div>
          {formError ? <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{formError}</p> : null}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setFormOpen(false)} className={ghostBtn}>انصراف</button>
            <button type="submit" disabled={formBusy} className={primaryBtn}>
              {formBusy ? "در حال ذخیره…" : editing ? "ذخیرهٔ تغییرات" : "ایجاد محصول"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
