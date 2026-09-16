"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, Plus, Pencil, Trash2, Ticket, Percent, Hash, Calendar } from "lucide-react";
import type { Coupon, CreateCouponBody } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatDateFa, formatNumberFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";

const PAGE_SIZE = 10;

interface CouponForm {
  code: string;
  kind: "percentage" | "fixed_amount";
  value: string;
  minPurchaseToman: string;
  maxDiscountToman: string;
  usageLimit: string;
  startsAt: string;
  expiresAt: string;
  isActive: boolean;
}

const EMPTY_FORM: CouponForm = {
  code: "",
  kind: "percentage",
  value: "",
  minPurchaseToman: "",
  maxDiscountToman: "",
  usageLimit: "",
  startsAt: "",
  expiresAt: "",
  isActive: true,
};

export default function CouponsPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<Coupon[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CouponForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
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
    [api, appliedSearch]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function openCreate() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormOpen(true);
    setError(null);
  }

  function openEdit(c: Coupon) {
    setForm({
      code: c.code,
      kind: c.kind,
      value: String(c.value),
      minPurchaseToman: c.minPurchaseToman != null ? String(c.minPurchaseToman) : "",
      maxDiscountToman: c.maxDiscountToman != null ? String(c.maxDiscountToman) : "",
      usageLimit: c.usageLimit != null ? String(c.usageLimit) : "",
      startsAt: c.startsAt ? c.startsAt.slice(0, 10) : "",
      expiresAt: c.expiresAt ? c.expiresAt.slice(0, 10) : "",
      isActive: c.isActive,
    });
    setEditingId(c.id);
    setFormOpen(true);
    setError(null);
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    if (!form.code.trim() || !form.value) {
      setError("کد تخفیف و مقدار الزامی هستند.");
      return;
    }
    setSaving(true);
    setError(null);
    const body: CreateCouponBody = {
      code: form.code.trim(),
      kind: form.kind,
      value: Number(form.value),
      isActive: form.isActive,
    };
    if (form.minPurchaseToman) body.minPurchaseToman = Number(form.minPurchaseToman);
    if (form.maxDiscountToman) body.maxDiscountToman = Number(form.maxDiscountToman);
    if (form.usageLimit) body.usageLimit = Number(form.usageLimit);
    if (form.startsAt) body.startsAt = form.startsAt;
    if (form.expiresAt) body.expiresAt = form.expiresAt;
    try {
      if (editingId) {
        await api.coupons.update(editingId, body);
      } else {
        await api.coupons.create(body);
      }
      setFormOpen(false);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ذخیره کد تخفیف");
    } finally {
      setSaving(false);
    }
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
            مدیریت کدهای تخفیف و اعتبارسنجی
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

      {/* Create / Edit form */}
      {formOpen && (
        <form
          onSubmit={submitForm}
          className="mb-6 rounded-xl border border-indigo-200 bg-indigo-50/50 p-5"
        >
          <h2 className="mb-4 text-sm font-bold text-indigo-900">
            {editingId ? "ویرایش کد تخفیف" : "کد تخفیف جدید"}
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">کد تخفیف *</label>
              <input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="WELCOME10"
                dir="ltr"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">نوع تخفیف *</label>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as "percentage" | "fixed_amount" })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                <option value="percentage">درصدی</option>
                <option value="fixed_amount">مبلغ ثابت</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {form.kind === "percentage" ? "درصد تخفیف *" : "مبلغ تخفیف (تومان) *"}
              </label>
              <input
                type="number"
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
                placeholder={form.kind === "percentage" ? "10" : "50000"}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">حداقل خرید (تومان)</label>
              <input
                type="number"
                value={form.minPurchaseToman}
                onChange={(e) => setForm({ ...form, minPurchaseToman: e.target.value })}
                placeholder="200000"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">حداکثر تخفیف (تومان)</label>
              <input
                type="number"
                value={form.maxDiscountToman}
                onChange={(e) => setForm({ ...form, maxDiscountToman: e.target.value })}
                placeholder="100000"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">محدودیت استفاده</label>
              <input
                type="number"
                value={form.usageLimit}
                onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
                placeholder="100"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">تاریخ شروع</label>
              <input
                type="date"
                value={form.startsAt}
                onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">تاریخ انقضا</label>
              <input
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div className="flex items-end">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                فعال
              </label>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? "در حال ذخیره…" : editingId ? "ذخیره تغییرات" : "ایجاد کد"}
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
            >
              انصراف
            </button>
          </div>
        </form>
      )}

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
                  <th className="px-4 py-3 text-start">نوع</th>
                  <th className="px-4 py-3 text-start">مقدار</th>
                  <th className="px-4 py-3 text-start">حداقل خرید</th>
                  <th className="px-4 py-3 text-start">استفاده</th>
                  <th className="px-4 py-3 text-start">انقضا</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-700">
                      {row.code}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {row.kind === "percentage" ? (
                        <span className="inline-flex items-center gap-1"><Percent className="h-3.5 w-3.5" /> درصدی</span>
                      ) : (
                        <span className="inline-flex items-center gap-1"><Hash className="h-3.5 w-3.5" /> مبلغ ثابت</span>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums font-semibold text-slate-900">
                      {row.kind === "percentage" ? `${row.value}٪` : formatToman(row.value)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">
                      {row.minPurchaseToman ? formatToman(row.minPurchaseToman) : "—"}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">
                      {formatNumberFa(row.usageCount)}
                      {row.usageLimit ? ` / ${formatNumberFa(row.usageLimit)}` : ""}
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
                ))}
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
