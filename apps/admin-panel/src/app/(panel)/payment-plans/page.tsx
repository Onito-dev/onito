"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Percent, Wallet } from "lucide-react";
import type { PaymentPlan } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatNumberFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Modal, Field, inputCls, primaryBtn, ghostBtn } from "@/components/ui";

const emptyForm = {
  nameFa: "",
  installmentCount: "3",
  interestRatePercent: "0",
  fixedFeeToman: "",
  descriptionFa: "",
  isActive: true,
  cashbackEnabled: true,
};

/** مدیریت طرح‌های اقساطی — admin-managed installment plans catalog. */
export default function PaymentPlansPage() {
  const { api } = useAuth();

  const [plans, setPlans] = useState<PaymentPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentPlan | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchPlans = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.paymentPlans
      .list()
      .then((res) => {
        if (!cancelled) setPlans(res as unknown as PaymentPlan[]);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت طرح‌های اقساطی");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => fetchPlans(), [fetchPlans]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (plan: PaymentPlan) => {
    setEditing(plan);
    setForm({
      nameFa: plan.nameFa,
      installmentCount: String(plan.installmentCount),
      interestRatePercent: String(plan.interestRatePercent),
      fixedFeeToman: plan.fixedFeeToman ? String(plan.fixedFeeToman) : "",
      descriptionFa: plan.descriptionFa ?? "",
      isActive: plan.isActive,
      cashbackEnabled: plan.cashbackEnabled !== false,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormBusy(true);
    setFormError(null);
    const body = {
      nameFa: form.nameFa.trim(),
      installmentCount: Math.max(1, Number(form.installmentCount) || 1),
      interestRatePercent: Number(form.interestRatePercent) || 0,
      ...(form.fixedFeeToman ? { fixedFeeToman: Number(form.fixedFeeToman) } : {}),
      ...(form.descriptionFa.trim() ? { descriptionFa: form.descriptionFa.trim() } : {}),
      isActive: form.isActive,
      cashbackEnabled: form.cashbackEnabled,
    };
    try {
      if (editing) {
        await api.paymentPlans.update(editing.id, body);
      } else {
        await api.paymentPlans.create(body);
      }
      setFormOpen(false);
      fetchPlans();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "خطا در ذخیرهٔ طرح");
    } finally {
      setFormBusy(false);
    }
  };

  const remove = async (plan: PaymentPlan) => {
    if (!window.confirm(`حذف طرح «${plan.nameFa}»؟ اگر در سفارش‌ها استفاده شده باشد فقط غیرفعال می‌شود.`)) return;
    setError(null);
    try {
      await api.paymentPlans.remove(plan.id);
      fetchPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در حذف طرح");
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">طرح‌های اقساطی</h1>
          <p className="mt-1 text-xs text-slate-500">
            مدیریت طرح‌های پرداخت قسطی که در تسویه به مشتریان ارائه می‌شود
          </p>
        </div>
        <button type="button" onClick={openCreate} className={primaryBtn}>
          <Plus className="me-1 h-4 w-4" />
          طرح جدید
        </button>
      </header>

      {error ? <div className="mb-4"><ErrorBox message={error} /></div> : null}

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : plans.length === 0 ? (
        <EmptyState
          title="طرحی تعریف نشده است"
          description="برای ارائهٔ پرداخت اقساطی، ابتدا یک طرح بسازید."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                <th className="px-4 py-3 text-start">نام طرح</th>
                <th className="px-4 py-3 text-start">تعداد اقساط</th>
                <th className="px-4 py-3 text-start">سود ماهانه</th>
                <th className="px-4 py-3 text-start">کارمزد هر قسط</th>
                <th className="px-4 py-3 text-start">کش‌بک</th>
                <th className="px-4 py-3 text-start">وضعیت</th>
                <th className="px-4 py-3 text-start"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plans.map((plan) => (
                <tr key={plan.id} className="transition-colors hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{plan.nameFa}</div>
                    {plan.descriptionFa ? (
                      <div className="mt-0.5 text-[11px] text-slate-400">{plan.descriptionFa}</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">
                    {formatNumberFa(plan.installmentCount)} قسط
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">
                    <span className="inline-flex items-center gap-1">
                      <Percent className="h-3.5 w-3.5 text-slate-400" />
                      {formatNumberFa(plan.interestRatePercent)}٪
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">
                    <span className="inline-flex items-center gap-1">
                      <Wallet className="h-3.5 w-3.5 text-slate-400" />
                      {plan.fixedFeeToman ? formatToman(plan.fixedFeeToman) : "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={plan.cashbackEnabled !== false ? "green" : "slate"}>
                      {plan.cashbackEnabled !== false ? "مشمول کش‌بک" : "بدون کش‌بک"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={plan.isActive ? "green" : "slate"}>
                      {plan.isActive ? "فعال" : "غیرفعال"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(plan)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        ویرایش
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(plan)}
                        title="حذف"
                        aria-label={`حذف ${plan.nameFa}`}
                        className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `ویرایش «${editing.nameFa}»` : "طرح اقساطی جدید"}
      >
        <form onSubmit={submitForm} className="space-y-3">
          <Field label="نام طرح *">
            <input
              className={inputCls}
              value={form.nameFa}
              onChange={(e) => setForm({ ...form, nameFa: e.target.value })}
              placeholder="مثلاً پرداخت ۳ قسطی"
              required
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="تعداد اقساط *">
              <input
                type="number"
                min={1}
                max={60}
                className={inputCls}
                value={form.installmentCount}
                onChange={(e) => setForm({ ...form, installmentCount: e.target.value })}
                required
              />
            </Field>
            <Field label="سود ماهانه (٪)">
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                className={inputCls}
                value={form.interestRatePercent}
                onChange={(e) => setForm({ ...form, interestRatePercent: e.target.value })}
              />
            </Field>
            <Field label="کارمزد ثابت هر قسط (تومان)">
              <input
                type="number"
                min={0}
                className={inputCls}
                value={form.fixedFeeToman}
                onChange={(e) => setForm({ ...form, fixedFeeToman: e.target.value })}
              />
            </Field>
            <Field label="وضعیت">
              <select
                className={inputCls}
                value={form.isActive ? "1" : "0"}
                onChange={(e) => setForm({ ...form, isActive: e.target.value === "1" })}
              >
                <option value="1">فعال</option>
                <option value="0">غیرفعال</option>
              </select>
            </Field>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-800">
              <input type="checkbox" checked={form.cashbackEnabled} onChange={(e) => setForm({ ...form, cashbackEnabled: e.target.checked })} aria-describedby="plan-cashback-help" />
              کش‌بک این طرح فعال باشد
            </label>
            <p id="plan-cashback-help" className="mt-1 text-xs leading-6 text-slate-500">
              با غیرفعال کردن، خریدهای جدید با این طرح حتی با کش‌بک اختصاصی محصول، کش‌بک نمی‌گیرند. سفارش‌های قبلی شرایط زمان ثبت خود را حفظ می‌کنند. فعال بودن این گزینه، نرخ کش‌بک محصول یا تنظیمات عمومی را اعمال می‌کند.
            </p>
          </div>
          <Field label="توضیحات">
            <input
              className={inputCls}
              value={form.descriptionFa}
              onChange={(e) => setForm({ ...form, descriptionFa: e.target.value })}
              placeholder="مثلاً سه قسط مساوی — بدون سود"
            />
          </Field>
          <p className="text-[11px] leading-5 text-slate-400">
            سود ماهانه به‌صورت ساده روی کل دوره محاسبه می‌شود: سود کل = اصل مبلغ × نرخ ماهانه × تعداد اقساط. کارمزد ثابت به هر قسط اضافه می‌گردد.
          </p>
          {formError ? <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{formError}</p> : null}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setFormOpen(false)} className={ghostBtn}>
              انصراف
            </button>
            <button type="submit" disabled={formBusy} className={primaryBtn}>
              {formBusy ? "در حال ذخیره…" : editing ? "ذخیرهٔ تغییرات" : "ایجاد طرح"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
