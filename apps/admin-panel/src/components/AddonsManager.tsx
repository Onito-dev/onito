"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Puzzle } from "lucide-react";
import type { ProductAddon } from "@onito/shared-types";
import type { ApiClient } from "@onito/api-client";
import { formatToman } from "@/lib/format";
import { Badge, ErrorBox, Modal, Field, inputCls, primaryBtn, ghostBtn } from "@/components/ui";

const emptyForm = {
  titleFa: "",
  description: "",
  priceToman: "",
  isActive: true,
  sortOrder: "0",
};

/**
 * افزونه‌های محصول — inline CRUD for a product's purchasable addons
 * (expansions, sleeves bundles, …). Used on the products page of both
 * panels; write access is enforced server-side by publisher isolation.
 */
export default function AddonsManager({
  api,
  productId,
  productTitle,
}: {
  api: ApiClient;
  productId: string;
  productTitle: string;
}) {
  const [addons, setAddons] = useState<ProductAddon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProductAddon | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchAddons = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.products.addons
      .list(productId)
      .then((res) => {
        if (!cancelled) setAddons(res as unknown as ProductAddon[]);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت افزونه‌ها");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, productId]);

  useEffect(() => fetchAddons(), [fetchAddons]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (addon: ProductAddon) => {
    setEditing(addon);
    setForm({
      titleFa: addon.titleFa,
      description: addon.description ?? "",
      priceToman: addon.priceToman ? String(addon.priceToman) : "",
      isActive: addon.isActive,
      sortOrder: String(addon.sortOrder),
    });
    setFormError(null);
    setFormOpen(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormBusy(true);
    setFormError(null);
    const body = {
      titleFa: form.titleFa.trim(),
      ...(form.description.trim() ? { description: form.description.trim() } : {}),
      priceToman: Number(form.priceToman) || 0,
      isActive: form.isActive,
      sortOrder: Number(form.sortOrder) || 0,
    };
    try {
      if (editing) {
        await api.products.addons.update(productId, editing.id, body);
      } else {
        await api.products.addons.create(productId, body);
      }
      setFormOpen(false);
      fetchAddons();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "خطا در ذخیرهٔ افزونه");
    } finally {
      setFormBusy(false);
    }
  };

  const remove = async (addon: ProductAddon) => {
    if (!window.confirm(`حذف افزونهٔ «${addon.titleFa}»؟`)) return;
    setError(null);
    try {
      await api.products.addons.remove(productId, addon.id);
      fetchAddons();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در حذف افزونه");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <Puzzle className="h-4 w-4 text-violet-500" />
          افزونه‌های «{productTitle}»
        </h3>
        <button type="button" onClick={openCreate} className={primaryBtn}>
          <Plus className="me-1 h-4 w-4" />
          افزونهٔ جدید
        </button>
      </div>

      {error ? <ErrorBox message={error} /> : null}

      {loading ? (
        <div className="flex justify-center py-8">
          <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
        </div>
      ) : addons.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-3 py-6 text-center text-xs text-slate-400">
          هنوز افزونه‌ای برای این محصول ثبت نشده است.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">
          {addons.map((addon) => (
            <div key={addon.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-slate-800">{addon.titleFa}</span>
                  <Badge tone={addon.isActive ? "green" : "slate"}>
                    {addon.isActive ? "فعال" : "غیرفعال"}
                  </Badge>
                </div>
                {addon.description ? (
                  <div className="mt-0.5 truncate text-[11px] text-slate-400">{addon.description}</div>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums text-sm font-semibold text-slate-900">
                  {formatToman(addon.priceToman)}
                </span>
                <button
                  type="button"
                  onClick={() => openEdit(addon)}
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600"
                  aria-label={`ویرایش ${addon.titleFa}`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => remove(addon)}
                  className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-600"
                  aria-label={`حذف ${addon.titleFa}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `ویرایش «${editing.titleFa}»` : "افزونهٔ جدید"}
      >
        <form onSubmit={submitForm} className="space-y-3">
          <Field label="عنوان افزونه *">
            <input
              className={inputCls}
              value={form.titleFa}
              onChange={(e) => setForm({ ...form, titleFa: e.target.value })}
              placeholder="مثلاً افزونهٔ ۵–۶ نفره"
              required
            />
          </Field>
          <Field label="توضیحات">
            <input
              className={inputCls}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="قیمت (تومان)">
              <input
                type="number"
                min={0}
                className={inputCls}
                value={form.priceToman}
                onChange={(e) => setForm({ ...form, priceToman: e.target.value })}
              />
            </Field>
            <Field label="ترتیب نمایش">
              <input
                type="number"
                className={inputCls}
                value={form.sortOrder}
                onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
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
          {formError ? <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{formError}</p> : null}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setFormOpen(false)} className={ghostBtn}>
              انصراف
            </button>
            <button type="submit" disabled={formBusy} className={primaryBtn}>
              {formBusy ? "در حال ذخیره…" : editing ? "ذخیرهٔ تغییرات" : "ایجاد افزونه"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
