"use client";

import React, { useCallback, useEffect, useState } from "react";
import type {
  Coupon,
  CouponAppliesTo,
  CreateCouponBody,
  UpdateCouponBody,
} from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { Modal, Field, inputCls, primaryBtn, ghostBtn, ErrorBox } from "@/components/ui";

/**
 * Create/edit one of the publisher's OWN discount codes.
 *
 * Two rules the panel makes visible instead of hiding:
 *
 * - The code belongs to this publisher. The API pins it to their publisherId,
 *   so it can only ever discount their own products and campaigns — and it shows
 *   up only in this panel. Public codes are an admin-only power.
 * - The restrictions can therefore only name their own products and campaigns.
 *
 * `appliesTo` picks the line kinds the code may discount: ready products,
 * pre-orders (campaign lines), installments (lines paying through a plan).
 * `usageLimit` is the global cap, `perCustomerLimit` the per-buyer one — a code
 * can be unlimited overall and still capped per customer.
 */
export interface CouponFormProps {
  open: boolean;
  onClose: () => void;
  editing: Coupon | null;
  onSaved: () => void;
}

type RestrictionScope = "product" | "campaign";

interface RestrictionRow {
  scope: RestrictionScope;
  entityId: string;
}

interface FormState {
  code: string;
  kind: "percentage" | "fixed_amount";
  value: string;
  minPurchaseToman: string;
  maxDiscountToman: string;
  usageLimit: string;
  perCustomerLimit: string;
  appliesTo: CouponAppliesTo[];
  startsAt: string;
  expiresAt: string;
  isActive: boolean;
  restrictions: RestrictionRow[];
}

const EMPTY: FormState = {
  code: "",
  kind: "percentage",
  value: "",
  minPurchaseToman: "",
  maxDiscountToman: "",
  usageLimit: "",
  perCustomerLimit: "",
  appliesTo: ["product", "preorder", "installment"],
  startsAt: "",
  expiresAt: "",
  isActive: true,
  restrictions: [],
};

const APPLIES_OPTIONS: { key: CouponAppliesTo; label: string }[] = [
  { key: "product", label: "محصولات آماده فروش" },
  { key: "preorder", label: "پیش‌خرید (کمپین)" },
  { key: "installment", label: "پرداخت اقساطی" },
];

type Option = { id: string; label: string };

export default function CouponForm({ open, onClose, editing, onSaved }: CouponFormProps) {
  const { api } = useAuth();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<Partial<Record<RestrictionScope, Option[]>>>({});

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editing) {
      setForm({
        code: editing.code,
        kind: editing.kind,
        value: String(editing.value),
        minPurchaseToman: editing.minPurchaseToman != null ? String(editing.minPurchaseToman) : "",
        maxDiscountToman: editing.maxDiscountToman != null ? String(editing.maxDiscountToman) : "",
        usageLimit: editing.usageLimit != null ? String(editing.usageLimit) : "",
        perCustomerLimit:
          editing.perCustomerLimit != null ? String(editing.perCustomerLimit) : "",
        appliesTo:
          editing.appliesTo && editing.appliesTo.length
            ? editing.appliesTo
            : ["product", "preorder", "installment"],
        startsAt: editing.startsAt ? editing.startsAt.slice(0, 10) : "",
        expiresAt: editing.expiresAt ? editing.expiresAt.slice(0, 10) : "",
        isActive: editing.isActive,
        // Only own-catalog restrictions can come back from the API (the service
        // refuses the rest), so anything else is dropped rather than shown as a
        // row the publisher cannot save.
        restrictions:
          editing.restrictions
            ?.filter((r) => r.scope === "product" || r.scope === "campaign")
            .map((r) => ({ scope: r.scope as RestrictionScope, entityId: r.entityId })) ?? [],
      });
    } else {
      setForm(EMPTY);
    }
  }, [open, editing]);

  /** The publisher's OWN products/campaigns, loaded once per scope on demand. */
  const loadOptions = useCallback(
    async (scope: RestrictionScope) => {
      if (options[scope]) return;
      try {
        if (scope === "product") {
          const res = await api.products.list({ pageSize: 200 });
          const rows = (res as unknown as Paginated<Record<string, unknown>>).data ?? [];
          setOptions((prev) => ({
            ...prev,
            product: rows.map((r) => ({ id: String(r.id), label: String(r.titleFa ?? r.id) })),
          }));
        } else {
          const res = await api.campaigns.list({ pageSize: 200 });
          const rows = (res as unknown as Paginated<Record<string, unknown>>).data ?? [];
          setOptions((prev) => ({
            ...prev,
            campaign: rows.map((r) => ({ id: String(r.id), label: String(r.titleFa ?? r.id) })),
          }));
        }
      } catch {
        setOptions((prev) => ({ ...prev, [scope]: [] }));
      }
    },
    [api, options]
  );

  function addRestriction() {
    setForm((prev) => ({ ...prev, restrictions: [...prev.restrictions, { scope: "product", entityId: "" }] }));
    void loadOptions("product");
  }

  function updateRestriction(index: number, patch: Partial<RestrictionRow>) {
    setForm((prev) => ({
      ...prev,
      restrictions: prev.restrictions.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }));
    if (patch.scope) void loadOptions(patch.scope);
  }

  function toggleAppliesTo(key: CouponAppliesTo) {
    setForm((prev) => ({
      ...prev,
      appliesTo: prev.appliesTo.includes(key)
        ? prev.appliesTo.filter((k) => k !== key)
        : [...prev.appliesTo, key],
    }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.code.trim() || !form.value) {
      setError("کد تخفیف و مقدار الزامی هستند.");
      return;
    }
    if (!form.appliesTo.length) {
      setError("حداقل یکی از موارد «محصولات آماده»، «پیش‌خرید» یا «اقساط» را انتخاب کنید.");
      return;
    }
    if (form.restrictions.some((r) => !r.entityId)) {
      setError("برای هر محدودیت یک مورد انتخاب کنید یا آن ردیف را حذف کنید.");
      return;
    }

    setSaving(true);
    setError(null);
    const body: CreateCouponBody = {
      code: form.code.trim(),
      kind: form.kind,
      value: Number(form.value),
      isActive: form.isActive,
      appliesTo: form.appliesTo,
      restrictions: form.restrictions.length ? form.restrictions : undefined,
    };
    if (form.minPurchaseToman) body.minPurchaseToman = Number(form.minPurchaseToman);
    if (form.maxDiscountToman) body.maxDiscountToman = Number(form.maxDiscountToman);
    if (form.usageLimit) body.usageLimit = Number(form.usageLimit);
    if (form.perCustomerLimit) body.perCustomerLimit = Number(form.perCustomerLimit);
    if (form.startsAt) body.startsAt = form.startsAt;
    if (form.expiresAt) body.expiresAt = form.expiresAt;

    try {
      if (editing) {
        await api.coupons.update(editing.id, body as UpdateCouponBody);
      } else {
        await api.coupons.create(body);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ذخیره کد تخفیف");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} wide title={editing ? `ویرایش کد ${editing.code}` : "کد تخفیف جدید"}>
      <form onSubmit={submit} className="space-y-4">
        {error ? <ErrorBox message={error} /> : null}

        <p className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5 text-[11px] leading-5 text-indigo-900">
          این کد مخصوص محصولات و کمپین‌های خودِ شماست و فقط در همین پنل دیده می‌شود. کد عمومی را فقط
          مدیر فروشگاه می‌سازد.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="کد تخفیف *">
            <input
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="SUMMER25"
              dir="ltr"
              className={`${inputCls} font-mono`}
            />
          </Field>
          <Field label="نوع تخفیف *">
            <select
              value={form.kind}
              onChange={(e) =>
                setForm({ ...form, kind: e.target.value as "percentage" | "fixed_amount" })
              }
              className={inputCls}
            >
              <option value="percentage">درصدی</option>
              <option value="fixed_amount">مبلغ ثابت</option>
            </select>
          </Field>
          <Field label={form.kind === "percentage" ? "درصد تخفیف *" : "مبلغ تخفیف (تومان) *"}>
            <input
              type="number"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
              placeholder={form.kind === "percentage" ? "10" : "50000"}
              className={inputCls}
            />
          </Field>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
          <span className="mb-2 block text-xs font-bold text-slate-700">
            این کد روی چه چیزی اعمال شود؟
          </span>
          <div className="flex flex-wrap gap-3">
            {APPLIES_OPTIONS.map((option) => (
              <label key={option.key} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.appliesTo.includes(option.key)}
                  onChange={() => toggleAppliesTo(option.key)}
                  className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                {option.label}
              </label>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-5 text-slate-500">
            «پیش‌خرید» یعنی ردیف‌هایی که از صفحهٔ کمپین شما ثبت شده‌اند و «اقساط» یعنی ردیف‌هایی که با
            طرح پرداخت اقساطی پرداخت می‌شوند. تخفیف فقط روی جمع همان ردیف‌ها حساب می‌شود.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="حداقل خرید (تومان)">
            <input
              type="number"
              value={form.minPurchaseToman}
              onChange={(e) => setForm({ ...form, minPurchaseToman: e.target.value })}
              placeholder="200000"
              className={inputCls}
            />
          </Field>
          <Field label="حداکثر تخفیف (تومان)">
            <input
              type="number"
              value={form.maxDiscountToman}
              onChange={(e) => setForm({ ...form, maxDiscountToman: e.target.value })}
              placeholder="100000"
              className={inputCls}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="سقف کل استفاده (خالی = نامحدود)">
            <input
              type="number"
              value={form.usageLimit}
              onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
              placeholder="100"
              className={inputCls}
            />
          </Field>
          <Field label="سقف استفاده هر نفر (خالی = نامحدود)">
            <input
              type="number"
              value={form.perCustomerLimit}
              onChange={(e) => setForm({ ...form, perCustomerLimit: e.target.value })}
              placeholder="1"
              className={inputCls}
            />
          </Field>
        </div>
        <p className="-mt-2 text-[11px] leading-5 text-slate-500">
          این دو مستقل‌اند: می‌توانید کد را نامحدود بگذارید ولی هر مشتری فقط یک بار بتواند از آن
          استفاده کند.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="تاریخ شروع">
            <input
              type="date"
              value={form.startsAt}
              onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
              className={inputCls}
            />
          </Field>
          <Field label="تاریخ انقضا">
            <input
              type="date"
              value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              className={inputCls}
            />
          </Field>
        </div>

        <div className="rounded-xl border border-slate-200 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">
              محدودیت به محصول یا کمپین خاص (اختیاری)
            </span>
            <button type="button" onClick={addRestriction} className={ghostBtn}>
              افزودن
            </button>
          </div>
          {form.restrictions.length === 0 ? (
            <p className="text-[11px] leading-5 text-slate-500">
              بدون محدودیت، کد روی همهٔ مواردی که در بالا انتخاب کردید اعمال می‌شود.
            </p>
          ) : (
            <div className="space-y-2">
              {form.restrictions.map((row, index) => (
                <div key={index} className="flex flex-wrap items-center gap-2">
                  <select
                    value={row.scope}
                    onChange={(e) =>
                      updateRestriction(index, {
                        scope: e.target.value as RestrictionScope,
                        entityId: "",
                      })
                    }
                    className={`${inputCls} sm:w-40`}
                  >
                    <option value="product">محصول خاص</option>
                    <option value="campaign">کمپین خاص</option>
                  </select>
                  <select
                    value={row.entityId}
                    onChange={(e) => updateRestriction(index, { entityId: e.target.value })}
                    className={`${inputCls} flex-1`}
                  >
                    <option value="">— انتخاب کنید —</option>
                    {(options[row.scope] ?? []).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        restrictions: prev.restrictions.filter((_, i) => i !== index),
                      }))
                    }
                    className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                  >
                    حذف
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
          />
          فعال باشد
        </label>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" onClick={onClose} className={ghostBtn}>
            انصراف
          </button>
          <button type="submit" disabled={saving} className={primaryBtn}>
            {saving ? "در حال ذخیره…" : editing ? "ذخیره تغییرات" : "ایجاد کد"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
