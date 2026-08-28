"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Edit3, Plus, Search, Tag, X } from "lucide-react";
import type { Coupon } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, formatNumberFa, formatToman } from "@/lib/format";
import { Badge, EmptyState, ErrorBox, Pagination, Spinner } from "@/components/ui";

type CouponRow = Coupon;
type RestrictionScope = "product" | "category" | "customer" | "campaign";

type RestrictionForm = {
  scope: RestrictionScope;
  entityId: string;
};

type CouponForm = {
  code: string;
  kind: "percentage" | "fixed_amount";
  value: string;
  minPurchaseToman: string;
  maxDiscountToman: string;
  usageLimit: string;
  startsAt: string;
  expiresAt: string;
  isActive: boolean;
  restrictions: RestrictionForm[];
};

const PAGE_SIZE = 10;
const KIND_OPTIONS: Array<{ value: CouponForm["kind"]; label: string }> = [
  { value: "percentage", label: "درصدی" },
  { value: "fixed_amount", label: "مبلغ ثابت" },
];
const SCOPE_OPTIONS: Array<{ value: RestrictionScope; label: string }> = [
  { value: "product", label: "محصول" },
  { value: "category", label: "دسته‌بندی" },
  { value: "customer", label: "مشتری" },
  { value: "campaign", label: "کمپین" },
];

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
  restrictions: [],
};

function toLocalDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

function toIso(value: string): string | undefined {
  return value ? new Date(value).toISOString() : undefined;
}

function formFromCoupon(coupon: Coupon): CouponForm {
  return {
    code: coupon.code,
    kind: coupon.kind,
    value: String(coupon.value),
    minPurchaseToman: coupon.minPurchaseToman == null ? "" : String(coupon.minPurchaseToman),
    maxDiscountToman: coupon.maxDiscountToman == null ? "" : String(coupon.maxDiscountToman),
    usageLimit: coupon.usageLimit == null ? "" : String(coupon.usageLimit),
    startsAt: toLocalDateTime(coupon.startsAt),
    expiresAt: toLocalDateTime(coupon.expiresAt),
    isActive: coupon.isActive,
    restrictions: (coupon.restrictions ?? []).map((restriction) => ({
      scope: restriction.scope,
      entityId: restriction.entityId,
    })),
  };
}

export default function CouponsPage() {
  const { api } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<CouponRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<CouponForm>(EMPTY_FORM);
  const [editing, setEditing] = useState<CouponRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.coupons
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: search || undefined,
          kind: kind || undefined,
          ...(activeFilter ? { isActive: activeFilter } : {}),
        })
        .then((result) => {
          if (cancelled) return;
          const paginated = result as unknown as Paginated<CouponRow>;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت کدهای تخفیف");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, activeFilter, kind, search]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  function updateField<K extends keyof CouponForm>(field: K, value: CouponForm[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, restrictions: [] });
    setFormError(null);
  }

  function openEdit(row: CouponRow) {
    setEditing(row);
    setForm(formFromCoupon(row));
    setFormError(null);
  }

  function closeForm() {
    if (saving) return;
    setEditing(null);
    setFormError(null);
  }

  function addRestriction() {
    updateField("restrictions", [...form.restrictions, { scope: "product", entityId: "" }]);
  }

  function updateRestriction(index: number, patch: Partial<RestrictionForm>) {
    updateField(
      "restrictions",
      form.restrictions.map((restriction, restrictionIndex) =>
        restrictionIndex === index ? { ...restriction, ...patch } : restriction
      )
    );
  }

  function removeRestriction(index: number) {
    updateField(
      "restrictions",
      form.restrictions.filter((_, restrictionIndex) => restrictionIndex !== index)
    );
  }

  function numberOrUndefined(value: string): number | undefined {
    if (!value.trim()) return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const value = Number(form.value);
    const minPurchase = numberOrUndefined(form.minPurchaseToman);
    const maxDiscount = numberOrUndefined(form.maxDiscountToman);
    const usageLimit = numberOrUndefined(form.usageLimit);

    if (!form.code.trim()) {
      setFormError("کد تخفیف الزامی است.");
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setFormError("مقدار تخفیف باید بزرگ‌تر از صفر باشد.");
      return;
    }
    if (form.kind === "percentage" && value > 100) {
      setFormError("تخفیف درصدی نمی‌تواند بیشتر از ۱۰۰ باشد.");
      return;
    }
    if (minPurchase !== undefined && (!Number.isInteger(minPurchase) || minPurchase < 0)) {
      setFormError("حداقل خرید باید عدد صحیح نامنفی باشد.");
      return;
    }
    if (maxDiscount !== undefined && (!Number.isInteger(maxDiscount) || maxDiscount < 0)) {
      setFormError("سقف تخفیف باید عدد صحیح نامنفی باشد.");
      return;
    }
    if (usageLimit !== undefined && (!Number.isInteger(usageLimit) || usageLimit <= 0)) {
      setFormError("محدودیت استفاده باید عدد صحیح مثبت باشد.");
      return;
    }
    if (form.startsAt && form.expiresAt && new Date(form.expiresAt) <= new Date(form.startsAt)) {
      setFormError("تاریخ پایان باید بعد از تاریخ شروع باشد.");
      return;
    }
    if (form.restrictions.some((restriction) => !restriction.entityId.trim())) {
      setFormError("شناسه همه محدودیت‌ها را وارد کنید یا ردیف خالی را حذف کنید.");
      return;
    }

    const payload = {
      code: form.code.trim(),
      kind: form.kind,
      value,
      minPurchaseToman: minPurchase,
      maxDiscountToman: maxDiscount,
      usageLimit,
      startsAt: toIso(form.startsAt),
      expiresAt: toIso(form.expiresAt),
      isActive: form.isActive,
      restrictions: form.restrictions.map((restriction) => ({
        scope: restriction.scope,
        entityId: restriction.entityId.trim(),
      })),
    };

    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await api.coupons.update(editing.id, payload);
      } else {
        await api.coupons.create(payload);
      }
      closeForm();
      fetchPage(page);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "خطا در ثبت کد تخفیف");
    } finally {
      setSaving(false);
    }
  }

  async function deactivate(row: CouponRow) {
    if (!window.confirm(`کد «${row.code}» غیرفعال شود؟`)) return;
    setRemovingId(row.id);
    setError(null);
    try {
      await api.coupons.remove(row.id);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در غیرفعال‌سازی کد تخفیف");
    } finally {
      setRemovingId(null);
    }
  }

  const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
  const labelClass = "mb-1.5 block text-xs font-semibold text-slate-600";

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">کدهای تخفیف</h1>
          <p className="mt-1 text-xs text-slate-500">ساخت، ویرایش و غیرفعال‌سازی کدهای تخفیف فروشگاه</p>
        </div>
        <button type="button" onClick={openCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700">
          <Plus className="h-4 w-4" /> کد تخفیف جدید
        </button>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="جستجوی کد تخفیف…" className={`${inputClass} pe-9`} />
        </form>
        <select value={kind} onChange={(event) => { setKind(event.target.value); setPage(1); }} aria-label="فیلتر نوع تخفیف" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500">
          <option value="">همه انواع</option>
          {KIND_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <select value={activeFilter} onChange={(event) => { setActiveFilter(event.target.value); setPage(1); }} aria-label="فیلتر وضعیت کد" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500">
          <option value="">همه وضعیت‌ها</option>
          <option value="true">فعال</option>
          <option value="false">غیرفعال</option>
        </select>
      </div>

      {error ? <div className="mb-4"><ErrorBox message={error} /></div> : null}
      {loading ? <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div> : rows.length === 0 ? <EmptyState title="کد تخفیفی یافت نشد" description="برای شروع یک کد تخفیف بسازید یا فیلترها را تغییر دهید." /> : <>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500"><th className="px-4 py-3 text-start">کد</th><th className="px-4 py-3 text-start">نوع تخفیف</th><th className="px-4 py-3 text-start">شرایط</th><th className="px-4 py-3 text-start">استفاده</th><th className="px-4 py-3 text-start">اعتبار</th><th className="px-4 py-3 text-start">وضعیت</th><th className="px-4 py-3 text-start">عملیات</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-slate-50">
                  <td className="px-4 py-3"><div dir="ltr" className="font-bold text-slate-900">{row.code}</div>{row.restrictions?.length ? <div className="mt-1 text-[11px] text-slate-400">محدود به {formatNumberFa(row.restrictions.length)} مورد</div> : null}</td>
                  <td className="px-4 py-3"><Badge tone={row.kind === "percentage" ? "violet" : "blue"}>{row.kind === "percentage" ? `${formatNumberFa(row.value)}٪` : formatToman(row.value)}</Badge></td>
                  <td className="px-4 py-3 text-xs text-slate-500">{row.minPurchaseToman != null ? <div>حداقل: {formatToman(row.minPurchaseToman)}</div> : null}{row.maxDiscountToman != null ? <div>سقف: {formatToman(row.maxDiscountToman)}</div> : null}{row.minPurchaseToman == null && row.maxDiscountToman == null ? "بدون شرط مبلغ" : null}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">{formatNumberFa(row.usageCount)}{row.usageLimit != null ? <span className="text-slate-400"> / {formatNumberFa(row.usageLimit)}</span> : <span className="text-slate-400"> / ∞</span>}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500"><div>{row.startsAt ? `از ${formatDateFa(row.startsAt)}` : "از اکنون"}</div><div>{row.expiresAt ? `تا ${formatDateFa(row.expiresAt)}` : "بدون انقضا"}</div></td>
                  <td className="px-4 py-3"><Badge tone={row.isActive ? "green" : "slate"}>{row.isActive ? "فعال" : "غیرفعال"}</Badge></td>
                  <td className="px-4 py-3"><div className="flex items-center gap-1.5"><button type="button" onClick={() => openEdit(row)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"><Edit3 className="h-3.5 w-3.5" />ویرایش</button>{row.isActive ? <button type="button" disabled={removingId === row.id} onClick={() => deactivate(row)} className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60">غیرفعال‌سازی</button> : null}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between"><span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} کد تخفیف</span><Pagination page={page} totalPages={totalPages} onChange={setPage} /></div>
      </>}

      {editing !== null || form.code !== "" || form.value !== "" ? <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-8" role="dialog" aria-modal="true" aria-label={editing ? "ویرایش کد تخفیف" : "کد تخفیف جدید"}>
        <form onSubmit={save} className="my-4 w-full max-w-2xl rounded-2xl bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4"><div><h2 className="text-base font-bold text-slate-900">{editing ? "ویرایش کد تخفیف" : "کد تخفیف جدید"}</h2><p className="mt-1 text-xs text-slate-500">قوانین تخفیف در سمت سرور دوباره بررسی می‌شوند.</p></div><button type="button" onClick={closeForm} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="بستن"><X className="h-5 w-5" /></button></div>
          <div className="space-y-4 p-5">
            {formError ? <ErrorBox message={formError} /> : null}
            <div className="grid gap-4 sm:grid-cols-2"><div><label className={labelClass}>کد تخفیف *</label><input required dir="ltr" value={form.code} onChange={(event) => updateField("code", event.target.value.toUpperCase())} placeholder="WELCOME20" className={inputClass} /></div><div><label className={labelClass}>نوع تخفیف *</label><select value={form.kind} onChange={(event) => updateField("kind", event.target.value as CouponForm["kind"])} className={inputClass}>{KIND_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div><div><label className={labelClass}>{form.kind === "percentage" ? "درصد تخفیف *" : "مبلغ تخفیف (تومان) *"}</label><input required type="number" min="0.01" max={form.kind === "percentage" ? 100 : undefined} step={form.kind === "percentage" ? "0.01" : "1"} value={form.value} onChange={(event) => updateField("value", event.target.value)} className={inputClass} /></div><div><label className={labelClass}>حداقل خرید (تومان)</label><input type="number" min="0" step="1" value={form.minPurchaseToman} onChange={(event) => updateField("minPurchaseToman", event.target.value)} className={inputClass} /></div><div><label className={labelClass}>سقف تخفیف (تومان)</label><input type="number" min="0" step="1" value={form.maxDiscountToman} onChange={(event) => updateField("maxDiscountToman", event.target.value)} className={inputClass} /></div><div><label className={labelClass}>حداکثر تعداد استفاده</label><input type="number" min="1" step="1" value={form.usageLimit} onChange={(event) => updateField("usageLimit", event.target.value)} className={inputClass} /></div><div><label className={labelClass}>شروع اعتبار</label><input type="datetime-local" value={form.startsAt} onChange={(event) => updateField("startsAt", event.target.value)} className={inputClass} /></div><div><label className={labelClass}>پایان اعتبار</label><input type="datetime-local" value={form.expiresAt} onChange={(event) => updateField("expiresAt", event.target.value)} className={inputClass} /></div></div>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.isActive} onChange={(event) => updateField("isActive", event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />کد فعال باشد</label>
            <section className="rounded-lg border border-slate-200 bg-slate-50/60 p-3"><div className="mb-3 flex items-center justify-between"><div><h3 className="text-sm font-bold text-slate-800">محدودیت‌ها</h3><p className="mt-0.5 text-[11px] text-slate-500">شناسه محصول، دسته‌بندی، مشتری یا کمپین را وارد کنید.</p></div><button type="button" onClick={addRestriction} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"><Plus className="h-3.5 w-3.5" />افزودن</button></div>{form.restrictions.length === 0 ? <p className="text-xs text-slate-400">بدون محدودیت؛ برای همه سبدها قابل استفاده است.</p> : <div className="space-y-2">{form.restrictions.map((restriction, index) => <div key={index} className="flex items-center gap-2"><select value={restriction.scope} onChange={(event) => updateRestriction(index, { scope: event.target.value as RestrictionScope })} className={`${inputClass} w-36`}>{SCOPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select><input dir="ltr" value={restriction.entityId} onChange={(event) => updateRestriction(index, { entityId: event.target.value })} placeholder="UUID شناسه" className={inputClass} /><button type="button" onClick={() => removeRestriction(index)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="حذف محدودیت"><X className="h-4 w-4" /></button></div>)}</div>}</section>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-4"><button type="button" onClick={closeForm} disabled={saving} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60">انصراف</button><button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"><Tag className="h-4 w-4" />{saving ? "در حال ثبت…" : editing ? "ذخیره تغییرات" : "ساخت کد تخفیف"}</button></div>
        </form>
      </div> : null}
    </div>
  );
}
