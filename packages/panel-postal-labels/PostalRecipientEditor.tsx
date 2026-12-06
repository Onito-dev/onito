"use client";

import { useEffect, useRef, useState } from "react";
import type { ApiClient } from "@onito/api-client";
import type { PostalOrder } from "./postal-labels";

const fields = [
  ["recipientName", "نام گیرنده"],
  ["recipientPhone", "شماره تماس گیرنده"],
  ["province", "استان گیرنده"],
  ["city", "شهر گیرنده"],
  ["postalCode", "کد پستی گیرنده"],
  ["fullAddress", "نشانی کامل گیرنده"],
] as const;

export type PostalRecipient = Record<(typeof fields)[number][0], string>;

export default function PostalRecipientEditor({ updateOrder, order, onSaved, onCancel }: {
  updateOrder: ApiClient["orders"]["update"];
  order: PostalOrder;
  onSaved: (recipient: PostalRecipient) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<PostalRecipient>(() => ({
    recipientName: order.recipientName || order.customerName || "",
    recipientPhone: order.recipientPhone || order.customerPhone || "",
    province: order.province || "",
    city: order.city || "",
    postalCode: order.postalCode || "",
    fullAddress: order.fullAddress || "",
  }));
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const inputs = form.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
    const target = Array.from(inputs ?? []).find(input => !input.value.trim()) ?? inputs?.[0];
    target?.focus();
  }, []);

  return <form ref={form} aria-label={`ویرایش گیرنده ${order.orderNumber}`} onSubmit={async event => {
    event.preventDefault();
    if (saving.current) return;
    const recipient = Object.fromEntries(fields.map(([key]) => [key, values[key].trim()])) as PostalRecipient;
    const missing = fields.find(([key]) => !recipient[key]);
    if (missing) {
      setError(`${missing[1]} را وارد کنید.`);
      form.current?.querySelector<HTMLElement>(`[name="${missing[0]}"]`)?.focus();
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await updateOrder(order.orderId, recipient);
      onSaved(recipient);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ذخیره اطلاعات گیرنده انجام نشد. دوباره تلاش کنید.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }} className="space-y-3 rounded-xl border border-indigo-200 bg-white p-4">
    <h3 className="text-sm font-bold">ویرایش اطلاعات گیرنده · {order.orderNumber}</h3>
    <p className="text-xs leading-6 text-slate-600">همه فیلدها الزامی هستند. تغییرات در سفارش ذخیره و در پیش‌نمایش و چاپ کارت استفاده می‌شوند.</p>
    <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2 disabled:opacity-60">
      {fields.map(([key, label]) => {
        const id = `postal-recipient-${order.orderId}-${key}`;
        const props = {
          id,
          name: key,
          required: true,
          value: values[key],
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues(previous => ({ ...previous, [key]: event.target.value })),
          className: "mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-indigo-600",
        };
        return <div key={key} className={`text-sm ${key === "fullAddress" ? "sm:col-span-2" : ""}`}><label htmlFor={id}>{label}</label>
          {key === "fullAddress" ? <textarea {...props} rows={3} /> : <input {...props} dir={key === "recipientPhone" || key === "postalCode" ? "ltr" : "rtl"} type={key === "recipientPhone" ? "tel" : "text"} inputMode={key === "postalCode" ? "numeric" : undefined} />}
        </div>;
      })}
    </fieldset>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="flex flex-wrap gap-3">
      <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-indigo-700 px-4 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50">{busy ? "در حال ذخیره…" : "ذخیره اطلاعات گیرنده"}</button>
      <button type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50">انصراف</button>
    </div>
  </form>;
}
