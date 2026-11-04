"use client";

import { useMemo, useState } from "react";
import type { ProductSalesRow } from "@onito/shared-types";
import { ORDER_STATUS, PAYMENT_STATUS, statusMeta } from "@/lib/format";

type Order = NonNullable<ProductSalesRow["customerOrders"]>[number];
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

export default function PostalLabels({ orders, productTitle, open, onToggle }: { orders: Order[]; productTitle: string; open: boolean; onToggle: () => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [perPage, setPerPage] = useState(4);
  const [sender, setSender] = useState({ name: "فروشگاه اونیتو", phone: "", address: "", postalCode: "" });
  const [error, setError] = useState("");
  const visible = useMemo(() => orders.filter(o => [o.orderNumber, o.recipientName, o.customerName, o.recipientPhone, o.customerPhone, o.city].some(v => v?.toLowerCase().includes(search.trim().toLowerCase()))), [orders, search]);
  const chosen = orders.filter(o => selected.includes(o.orderId));
  const allVisible = visible.length > 0 && visible.every(o => selected.includes(o.orderId));
  function print() {
    if (!sender.name.trim() || !sender.phone.trim() || !sender.address.trim() || !sender.postalCode.trim()) { setError("نام، شماره، آدرس و کد پستی فرستنده را کامل کنید."); return; }
    if (!chosen.length) { setError("حداقل یک سفارش را انتخاب کنید."); return; }
    const missing = chosen.filter(o => !(o.recipientName || o.customerName) || !(o.recipientPhone || o.customerPhone) || !o.fullAddress || !o.postalCode);
    if (missing.length) { setError(`اطلاعات گیرنده در ${missing.length} سفارش ناقص است؛ سفارش را ویرایش کنید یا از انتخاب خارج کنید.`); return; }
    const win = window.open("", "_blank");
    if (!win) { setError("پنجره چاپ باز نشد؛ بازشدن پنجره‌های جدید را در مرورگر مجاز کنید."); return; }
    setError("");
    const e = (v: string | null | undefined) => escapeHtml(v || "—");
    const cards = chosen.map(o => `<article><header><img src="${window.location.origin}/brand/onito-mark.png" alt=""><strong>فروشگاه اونیتو</strong><span>سفارش ${e(o.orderNumber)}</span></header><div class="sender"><b>فرستنده:</b> ${e(sender.name)}<br><b>شماره:</b> <bdi>${e(sender.phone)}</bdi>　 <b>کد پستی:</b> <bdi>${e(sender.postalCode)}</bdi><br><b>آدرس:</b> ${e(sender.address)}</div><div class="recipient"><b>گیرنده:</b> ${e(o.recipientName || o.customerName)}<br><b>شماره:</b> <bdi>${e(o.recipientPhone || o.customerPhone)}</bdi>　 <b>کد پستی:</b> <bdi>${e(o.postalCode)}</bdi><br><b>آدرس:</b> ${e([o.province, o.city, o.fullAddress].filter(Boolean).join('، '))}</div></article>`);
    const pages = Array.from({ length: Math.ceil(cards.length / perPage) }, (_, i) => `<section class="page">${cards.slice(i * perPage, (i + 1) * perPage).join("")}</section>`).join("");
    win.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>برچسب پستی ${e(productTitle)}</title><style>@font-face{font-family:Vazir;src:url('${window.location.origin}/brand/vazirmatn-arabic.woff2')}*{box-sizing:border-box}body{margin:0;font-family:Vazir,Tahoma,sans-serif;color:#111} @page{size:A4;margin:10mm}.page{height:277mm;display:grid;grid-template-rows:repeat(${perPage},1fr);break-after:page;gap:2mm}.page:last-child{break-after:auto}article{border:1px solid #333;padding:3mm 5mm;font-size:${perPage > 3 ? '9' : '11'}pt;line-height:1.55;overflow-wrap:anywhere}header{display:flex;align-items:center;gap:2mm;border-bottom:1px solid #aaa;margin-bottom:1mm}header img{width:12mm;height:9mm;object-fit:contain}header span{margin-right:auto;font-size:8pt}.sender{border-bottom:1px dashed #aaa;padding-bottom:1mm}.recipient{padding-top:1mm}@media screen{.page{width:190mm;margin:10mm auto}body{background:#eee}article{background:white}}</style></head><body>${pages}<script>window.onload=function(){document.fonts.ready.then(function(){window.print()})}<\/script></body></html>`);
    win.document.close();
  }
  return <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold text-slate-900">برچسب ارسال پستی</h3><p className="mt-1 text-xs text-slate-600">انتخاب سفارش‌های این محصول و تهیه برچسب روی کاغذ A4</p></div><button type="button" onClick={onToggle} aria-expanded={open} className="min-h-11 rounded-lg bg-indigo-700 px-4 text-sm font-bold text-white">{open ? "بستن بخش پستی" : "تهیه برچسب پستی"}</button></div>
    {open && <div className="space-y-4"><p className="text-xs text-slate-600">سفارش‌های لغو یا مرجوع‌شده در این فهرست نیستند. وضعیت و اطلاعات سفارش‌ها را پیش از ارسال بررسی کنید.</p>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">نام فرستنده<input className={input} value={sender.name} onChange={e => setSender({ ...sender, name: e.target.value })} /></label><label className="text-sm">شماره فرستنده<input className={input} value={sender.phone} onChange={e => setSender({ ...sender, phone: e.target.value })} /></label><label className="text-sm">آدرس فرستنده<input className={input} value={sender.address} onChange={e => setSender({ ...sender, address: e.target.value })} /></label><label className="text-sm">کد پستی فرستنده<input className={input} value={sender.postalCode} onChange={e => setSender({ ...sender, postalCode: e.target.value })} /></label></div>
      <div className="flex flex-wrap items-end gap-3"><label className="text-sm">تعداد آدرس در هر صفحه A4<select className={input} value={perPage} onChange={e => setPerPage(Number(e.target.value))}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></label><label className="min-w-48 flex-1 text-sm">جستجوی سفارش یا گیرنده<input className={input} value={search} onChange={e => setSearch(e.target.value)} /></label></div>
      <div className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white"><label className="flex items-center gap-2 border-b p-3 text-sm font-bold"><input type="checkbox" checked={allVisible} onChange={() => setSelected(allVisible ? selected.filter(id => !visible.some(o => o.orderId === id)) : Array.from(new Set([...selected, ...visible.map(o => o.orderId)])))} /> انتخاب همه نتایج</label>{visible.map(o => <label key={o.orderId} className="flex items-start gap-2 border-b border-slate-100 p-3 text-sm"><input type="checkbox" className="mt-1" checked={selected.includes(o.orderId)} onChange={() => setSelected(selected.includes(o.orderId) ? selected.filter(id => id !== o.orderId) : [...selected, o.orderId])} /><span><b>{o.recipientName || o.customerName}</b> — {o.orderNumber} — {o.recipientPhone || o.customerPhone || "بدون شماره"}<span className="block text-xs text-slate-500">{[o.province, o.city, o.fullAddress].filter(Boolean).join("، ") || "بدون آدرس"} {o.postalCode ? ` — ${o.postalCode}` : " — بدون کد پستی"}</span><span className="block text-xs text-slate-500">وضعیت سفارش: {statusMeta(ORDER_STATUS, o.orderStatus).label} | پرداخت: {statusMeta(PAYMENT_STATUS, o.paymentStatus).label}</span></span></label>)}{!visible.length && <p className="p-3 text-sm text-slate-500">سفارشی یافت نشد.</p>}</div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex flex-wrap items-center gap-3"><button type="button" onClick={print} disabled={!chosen.length} className="min-h-11 rounded-lg bg-indigo-700 px-4 text-sm font-bold text-white disabled:opacity-50">چاپ یا ذخیره PDF ({chosen.length})</button><p className="text-xs text-slate-600">در پنجره چاپ، مقصد را «ذخیره به صورت PDF» و اندازه کاغذ را A4 انتخاب کنید؛ برای آدرس‌های طولانی، پیش‌نمایش چاپ را بررسی کنید.</p></div>
    </div>}
  </section>;
}
