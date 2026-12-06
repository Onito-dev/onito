"use client";

import { customInstallmentTermsSchema } from "@onito/shared-types";

const fields = [
  { key: "count", label: "تعداد پرداخت‌ها (با پیش‌پرداخت)", min: 2, max: 60 },
  { key: "advancePercent", label: "پیش‌پرداخت (درصد)", min: 1, max: 99, placeholder: "سهم برابر" },
  { key: "intervalMonths", label: "فاصلهٔ سررسیدها (ماه شمسی)", min: 1, max: 12 },
] as const;

export type CustomInstallmentDraft = Record<(typeof fields)[number]["key"], string>;

const defaultDraft: CustomInstallmentDraft = { count: "3", advancePercent: "", intervalMonths: "1" };

export function parseCustomInstallmentDraft(draft: CustomInstallmentDraft) {
  return customInstallmentTermsSchema.safeParse({
    installmentCount: Number(draft.count),
    advancePercent: draft.advancePercent === "" ? undefined : Number(draft.advancePercent),
    intervalMonths: Number(draft.intervalMonths),
  });
}

export default function CustomInstallmentFields({ draft, onChange, disabled }: {
  draft: CustomInstallmentDraft | null;
  onChange: (value: CustomInstallmentDraft | null) => void;
  disabled: boolean;
}) {
  return <fieldset disabled={disabled} className="w-full space-y-2 border-t border-slate-200 pt-2">
    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
      <input type="checkbox" checked={draft !== null} onChange={(event) => onChange(event.target.checked ? defaultDraft : null)} />
      اقساط سفارشی برای محصول جدید
    </label>
    {draft && <div className="grid gap-2 sm:grid-cols-3">
      {fields.map(({ key, label, min, max, ...options }) => (
        <label key={key} className="text-[11px] font-semibold text-slate-500">
          {label}
          <input
            type="number"
            min={min}
            max={max}
            step={1}
            required={key !== "advancePercent"}
            value={draft[key]}
            onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-400"
            {...options}
          />
        </label>
      ))}
    </div>}
  </fieldset>;
}
