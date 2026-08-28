"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, Truck } from "lucide-react";
import type { Paginated } from "@onito/api-client";
import type { Shipment } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, formatNumberFa } from "@/lib/format";
import { Badge, EmptyState, ErrorBox, Pagination, Spinner } from "@/components/ui";

const STATUS_OPTIONS = ["", "pending", "shipped", "in_transit", "delivered", "returned"];
const STATUS_META: Record<string, { label: string; tone: "slate" | "blue" | "green" | "red" | "amber" }> = { pending: { label: "در انتظار ارسال", tone: "amber" }, shipped: { label: "ارسال شد", tone: "blue" }, in_transit: { label: "در مسیر", tone: "blue" }, delivered: { label: "تحویل شد", tone: "green" }, returned: { label: "مرجوع شد", tone: "red" } };
type Row = Shipment & { order?: { id: string; orderNumber: string; recipientName?: string | null; recipientPhone?: string | null; customer?: { user?: { displayName?: string | null; phone?: string | null } | null } | null } | null; method?: { nameFa?: string | null } | null };

export default function ShipmentsPage() {
  const { api } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tracking, setTracking] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback((targetPage: number) => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.shipping.shipments.list({ page: targetPage, pageSize: 10, search: search || undefined, status: status || undefined }).then((result) => {
      if (cancelled) return;
      const paginated = result as unknown as Paginated<Row>;
      setRows(paginated.data ?? []); setTotal(paginated.total ?? 0); setTotalPages(Math.max(1, paginated.totalPages ?? 1));
    }).catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت محموله‌ها"); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [api, search, status]);
  useEffect(() => load(page), [load, page]);

  function submitSearch(event: React.FormEvent) { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); }
  function startEdit(row: Row) { setEditingId(row.id); setTracking(row.trackingNumber ?? ""); setNextStatus(row.status === "pending" ? "shipped" : row.status === "shipped" ? "in_transit" : row.status === "in_transit" ? "delivered" : row.status); }
  async function save(row: Row) {
    if (!tracking.trim() && (nextStatus === "shipped" || nextStatus === "in_transit")) { setError("برای ارسال، کد رهگیری را وارد کنید."); return; }
    setSaving(true); setError(null);
    try { await api.shipping.shipments.update(row.id, { trackingNumber: tracking.trim() || undefined, status: nextStatus as "pending" | "shipped" | "in_transit" | "delivered" | "returned" }); setEditingId(null); load(page); } catch (err) { setError(err instanceof Error ? err.message : "خطا در به‌روزرسانی محموله"); } finally { setSaving(false); }
  }

  return <div className="mx-auto max-w-6xl"><header className="mb-6"><h1 className="text-xl font-bold text-slate-900">محموله‌ها</h1><p className="mt-1 text-xs text-slate-500">ارسال سفارش‌های شما؛ هزینه ارسال برای مشتری رایگان است.</p></header><div className="mb-4 flex flex-wrap gap-3"><form onSubmit={submitSearch} className="relative min-w-64 flex-1"><Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="جستجوی شماره سفارش…" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100" /></form><select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="فیلتر وضعیت محموله" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500"><option value="">همه وضعیت‌ها</option>{STATUS_OPTIONS.slice(1).map((option) => <option key={option} value={option}>{STATUS_META[option].label}</option>)}</select></div>{error ? <div className="mb-4"><ErrorBox message={error} /></div> : null}{loading ? <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div> : rows.length === 0 ? <EmptyState title="محموله‌ای یافت نشد" /> : <><div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500"><th className="px-4 py-3 text-start">سفارش</th><th className="px-4 py-3 text-start">گیرنده</th><th className="px-4 py-3 text-start">کد رهگیری</th><th className="px-4 py-3 text-start">وضعیت</th><th className="px-4 py-3 text-start">عملیات</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row) => editingId === row.id ? <React.Fragment key={row.id}><tr className="bg-sky-50/50"><td className="px-4 py-3 font-medium" dir="ltr">{row.order?.orderNumber ?? "—"}</td><td className="px-4 py-3">{row.order?.recipientName ?? row.order?.customer?.user?.displayName ?? "—"}</td><td className="px-4 py-3"><input dir="ltr" value={tracking} onChange={(event) => setTracking(event.target.value)} placeholder="کد رهگیری" className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-sky-500" /></td><td className="px-4 py-3"><select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"><option value="pending">در انتظار ارسال</option><option value="shipped">ارسال شد</option><option value="in_transit">در مسیر</option><option value="delivered">تحویل شد</option><option value="returned">مرجوع شد</option></select></td><td className="px-4 py-3"><div className="flex gap-2"><button type="button" disabled={saving} onClick={() => save(row)} className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60">{saving ? "در حال ثبت…" : "ذخیره"}</button><button type="button" onClick={() => setEditingId(null)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50">انصراف</button></div></td></tr></React.Fragment> : <tr key={row.id} className="hover:bg-slate-50"><td className="px-4 py-3"><div className="font-medium text-slate-900" dir="ltr">{row.order?.orderNumber ?? "—"}</div><div className="mt-0.5 text-[11px] text-slate-400">{formatDateFa(row.createdAt)}</div></td><td className="px-4 py-3"><div className="text-slate-700">{row.order?.recipientName ?? row.order?.customer?.user?.displayName ?? "—"}</div><div dir="ltr" className="text-[11px] text-slate-400">{row.order?.recipientPhone ?? row.order?.customer?.user?.phone ?? ""}</div></td><td className="px-4 py-3 text-slate-600" dir="ltr">{row.trackingNumber ?? "—"}</td><td className="px-4 py-3"><Badge tone={STATUS_META[row.status]?.tone ?? "slate"}>{STATUS_META[row.status]?.label ?? row.status}</Badge></td><td className="px-4 py-3"><button type="button" onClick={() => startEdit(row)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"><Truck className="h-3.5 w-3.5" />مدیریت ارسال</button></td></tr>)}</tbody></table></div><div className="flex items-center justify-between"><span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} محموله</span><Pagination page={page} totalPages={totalPages} onChange={setPage} /></div></>}</div>;
}
