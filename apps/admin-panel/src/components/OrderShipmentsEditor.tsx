"use client";

import React, { useState } from "react";
import type { Shipment, ShipmentStatus } from "@onito/shared-types";
import { SHIPPING_CARRIERS, SHIPMENT_STATUSES, normalizeTrackingNumber, resolveShippingCarrier, shipmentTrackingUrl, shippingCarrierLabel } from "@onito/shared-types/shipping";
import { Truck, Plus, Pencil, ExternalLink } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export function OrderShipmentsEditor({ orderId, orderStatus, shipments = [], onSaved }: {
  orderId: string; orderStatus: string; shipments?: Shipment[]; onSaved: () => void;
}) {
  const { api, me } = useAuth();
  const [editing, setEditing] = useState<string | null>(null);
  const [carrier, setCarrier] = useState("post");
  const [customCarrier, setCustomCarrier] = useState("");
  const [code, setCode] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [status, setStatus] = useState<ShipmentStatus>("pending");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const canEdit = Boolean(me && (me.roles.some((r) => r === "admin" || r === "super_admin") ||
    me.permissions.some((p) => p === "shipping.update" || p === "orders.update"))) &&
    !["cancelled", "refunded"].includes(orderStatus);

  function start(shipment?: Shipment) {
    const raw = shipment?.carrier || shipment?.method?.carrier;
    const resolved = resolveShippingCarrier(raw);
    const known = SHIPPING_CARRIERS.some((c) => c.value === resolved);
    setEditing(shipment?.id ?? "new");
    setCarrier(raw ? known ? resolved : "other" : "post");
    setCustomCarrier(!known ? raw || "" : "");
    setCode(shipment?.trackingNumber ?? "");
    setTrackingUrl(shipment?.trackingUrl ?? "");
    setStatus(shipment?.status ?? "pending");
    setError(null);
    setSuccess(null);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editing || busy) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const body = {
        carrier: carrier === "other" ? customCarrier.trim() || "other" : carrier,
        trackingNumber: normalizeTrackingNumber(code),
        trackingUrl: carrier === "other" ? trackingUrl.trim() : "",
      };
      if (editing === "new") await api.shipping.shipments.create({ ...body, orderId });
      else await api.shipping.shipments.update(editing, { ...body, status });
      setEditing(null);
      setSuccess("اطلاعات رهگیری ذخیره شد و در پنل مشتری قابل مشاهده است.");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ثبت اطلاعات رهگیری انجام نشد.");
    } finally { setBusy(false); }
  }

  const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="ارسال و کد رهگیری">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Truck className="h-4 w-4" /> ارسال و کد رهگیری</h2>
        {canEdit && <button type="button" disabled={busy} onClick={() => start()} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Plus className="h-3.5 w-3.5" /> افزودن مرسوله</button>}
      </div>
      {shipments.length === 0 && <p className="text-xs text-slate-500">هنوز مرسوله‌ای برای این سفارش ثبت نشده است.</p>}
      <div className="space-y-2">
        {shipments.map((shipment) => {
          const provider = shipment.carrier || shipment.method?.carrier;
          const url = shipmentTrackingUrl(provider, shipment.trackingUrl);
          return <div key={shipment.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-slate-800">{provider ? shippingCarrierLabel(provider) : shipment.method?.nameFa || "مرسوله سفارش"}</strong>
              <span className="text-slate-500">{SHIPMENT_STATUSES[shipment.status] || shipment.status}</span>
            </div>
            {shipment.method?.nameFa && <p className="mt-1 text-slate-500">روش ارسال: {shipment.method.nameFa}</p>}
            <p className="mt-2 text-slate-600">کد رهگیری: <code dir="ltr" className="inline-block max-w-full select-all break-all font-bold">{shipment.trackingNumber || "ثبت نشده"}</code></p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {canEdit && <button type="button" disabled={busy} onClick={() => start(shipment)} className="inline-flex items-center gap-1 font-semibold text-indigo-600 disabled:opacity-50"><Pencil className="h-3 w-3" /> ثبت / ویرایش رهگیری</button>}
              {url && shipment.trackingNumber && <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-slate-600">سامانه رهگیری <ExternalLink className="h-3 w-3" /></a>}
            </div>
          </div>;
        })}
      </div>
      {editing && <form onSubmit={save} className="mt-4 space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
        <h3 className="text-xs font-bold text-slate-800">{editing === "new" ? "مرسوله جدید" : "ویرایش مرسوله"}</h3>
        <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2 disabled:opacity-60">
          <label className="space-y-1 text-xs text-slate-600"><span>شرکت ارسال</span>
            <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className={field}>
              {SHIPPING_CARRIERS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs text-slate-600"><span>کد رهگیری / شماره بارنامه</span>
            <input dir="ltr" required maxLength={100} value={code} onChange={(e) => setCode(e.target.value)} className={field} autoComplete="off" />
          </label>
          {carrier === "other" && <>
            <label className="space-y-1 text-xs text-slate-600"><span>نام شرکت ارسال</span>
              <input required maxLength={100} value={customCarrier} onChange={(e) => setCustomCarrier(e.target.value)} className={field} />
            </label>
            <label className="space-y-1 text-xs text-slate-600"><span>لینک رهگیری (اختیاری، https)</span>
              <input type="url" dir="ltr" maxLength={2048} placeholder="https://..." value={trackingUrl} onChange={(e) => setTrackingUrl(e.target.value)} className={field} />
            </label>
          </>}
          {editing !== "new" && <label className="space-y-1 text-xs text-slate-600"><span>وضعیت مرسوله</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as ShipmentStatus)} className={field}>
              {Object.entries(SHIPMENT_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>}
        </fieldset>
        <p className="text-[11px] text-slate-500">کد را دقیقاً مطابق رسید شرکت ارسال وارد کنید. ثبت کد به‌تنهایی وضعیت سفارش را تغییر نمی‌دهد.</p>
        <div className="flex items-center gap-2">
          <button type="submit" disabled={busy || !code.trim()} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy ? "در حال ذخیره…" : "ذخیره کد رهگیری"}</button>
          <button type="button" disabled={busy} onClick={() => setEditing(null)} className="rounded-lg px-3 py-2 text-xs text-slate-600">انصراف</button>
        </div>
      </form>}
      {error && <p role="alert" className="mt-3 text-xs text-red-600">{error}</p>}
      {success && <p role="status" className="mt-3 text-xs text-emerald-700">{success}</p>}
    </section>
  );
}
