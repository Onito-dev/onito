"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Eye, Search, Truck } from "lucide-react";
import type { Paginated } from "@onito/api-client";
import type { Shipment, ShippingMethod } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, formatNumberFa, statusMeta } from "@/lib/format";
import { Badge, EmptyState, ErrorBox, Pagination, Spinner } from "@/components/ui";

const STATUS_OPTIONS = ["", "pending", "shipped", "in_transit", "delivered", "returned"];
const STATUS_META: Record<string, { label: string; tone: "slate" | "blue" | "green" | "red" | "amber" }> = {
  pending: { label: "در انتظار ارسال", tone: "amber" },
  shipped: { label: "ارسال شد", tone: "blue" },
  in_transit: { label: "در مسیر", tone: "blue" },
  delivered: { label: "تحویل شد", tone: "green" },
  returned: { label: "مرجوع شد", tone: "red" },
};

type Row = Shipment & {
  order?: { id: string; orderNumber: string; recipientName?: string | null; recipientPhone?: string | null; orderStatus?: string; customer?: { user?: { displayName?: string | null; phone?: string | null } | null } | null } | null;
  method?: { nameFa?: string | null; carrier?: string | null } | null;
};

export default function ShippingPage() {
  const { api } = useAuth();
  const [tab, setTab] = useState<"shipments" | "methods">("shipments");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Row[]>([]);
  const [methods, setMethods] = useState<ShippingMethod[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((targetPage: number) => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const request = tab === "shipments"
      ? api.shipping.shipments.list({ page: targetPage, pageSize: 10, search: appliedSearch || undefined, status: status || undefined })
      : api.shipping.methods.list({ page: targetPage, pageSize: 10, search: appliedSearch || undefined });
    request.then((result) => {
      if (cancelled) return;
      const paginated = result as unknown as Paginated<Row & ShippingMethod>;
      if (tab === "shipments") setRows(paginated.data as Row[]);
      else setMethods(paginated.data as ShippingMethod[]);
      setTotal(paginated.total ?? 0);
      setTotalPages(Math.max(1, paginated.totalPages ?? 1));
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت اطلاعات ارسال");
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [api, appliedSearch, status, tab]);

  useEffect(() => load(page), [load, page]);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
  }

  function switchTab(next: "shipments" | "methods") {
    setTab(next);
    setPage(1);
    setStatus("");
  }

  return <div className="mx-auto max-w-6xl">
    <header className="mb-6"><h1 className="text-xl font-bold text-slate-900">ارسال و محموله‌ها</h1><p className="mt-1 text-xs text-slate-500">ارسال رایگان است؛ ناشر مسئول آماده‌سازی و تحویل سفارش است.</p></header>
    <div className="mb-4 inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm"><button type="button" onClick={() => switchTab("shipments")} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "shipments" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}><Truck className="me-2 inline h-4 w-4" />محموله‌ها</button><button type="button" onClick={() => switchTab("methods")} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "methods" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>روش‌ها</button></div>
    <div className="mb-4 flex flex-wrap gap-3"><form onSubmit={submitSearch} className="relative min-w-64 flex-1"><Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tab === "shipments" ? "جستجوی شماره سفارش…" : "جستجوی روش ارسال…"} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" /></form>{tab === "shipments" ? <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="فیلتر وضعیت محموله" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"><option value="">همه وضعیت‌ها</option>{STATUS_OPTIONS.slice(1).map((option) => <option key={option} value={option}>{STATUS_META[option].label}</option>)}</select> : null}</div>
    {error ? <ErrorBox message={error} /> : loading ? <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div> : tab === "shipments" ? rows.length === 0 ? <EmptyState title="محموله‌ای یافت نشد" /> : <><div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500"><th className="px-4 py-3 text-start">سفارش</th><th className="px-4 py-3 text-start">گیرنده</th><th className="px-4 py-3 text-start">روش</th><th className="px-4 py-3 text-start">رهگیری</th><th className="px-4 py-3 text-start">وضعیت</th><th className="px-4 py-3 text-start">تاریخ</th><th className="px-4 py-3 text-start" /></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row) => <tr key={row.id} className="hover:bg-slate-50"><td className="px-4 py-3"><Link href={`/orders/${row.order?.id ?? ""}`} className="font-medium text-indigo-600 hover:text-indigo-700"><span dir="ltr">{row.order?.orderNumber ?? "—"}</span></Link></td><td className="px-4 py-3"><div className="text-slate-700">{row.order?.recipientName ?? row.order?.customer?.user?.displayName ?? "—"}</div><div dir="ltr" className="text-[11px] text-slate-400">{row.order?.recipientPhone ?? row.order?.customer?.user?.phone ?? ""}</div></td><td className="px-4 py-3 text-slate-600">{row.method?.nameFa ?? "ارسال ناشر"}</td><td className="px-4 py-3 text-slate-600"><span dir="ltr">{row.trackingNumber ?? "—"}</span></td><td className="px-4 py-3"><Badge tone={STATUS_META[row.status]?.tone ?? "slate"}>{STATUS_META[row.status]?.label ?? row.status}</Badge></td><td className="whitespace-nowrap px-4 py-3 text-slate-500">{formatDateFa(row.createdAt)}</td><td className="px-4 py-3"><Link href={`/orders/${row.order?.id ?? ""}`} className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-700"><Eye className="h-3.5 w-3.5" />مشاهده</Link></td></tr>)}</tbody></table></div><div className="flex items-center justify-between"><span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} محموله</span><Pagination page={page} totalPages={totalPages} onChange={setPage} /></div></> : methods.length === 0 ? <EmptyState title="روش ارسالی ثبت نشده است" /> : <><div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500"><th className="px-4 py-3 text-start">روش</th><th className="px-4 py-3 text-start">حامل</th><th className="px-4 py-3 text-start">هزینه</th><th className="px-4 py-3 text-start">وضعیت</th><th className="px-4 py-3 text-start">ایجاد</th></tr></thead><tbody className="divide-y divide-slate-100">{methods.map((method) => <tr key={method.id} className="hover:bg-slate-50"><td className="px-4 py-3 font-medium text-slate-800">{method.nameFa}</td><td className="px-4 py-3 text-slate-600">{method.carrier ?? "—"}</td><td className="px-4 py-3 font-medium text-emerald-600">رایگان</td><td className="px-4 py-3"><Badge tone={method.isActive ? "green" : "slate"}>{method.isActive ? "فعال" : "غیرفعال"}</Badge></td><td className="px-4 py-3 text-slate-500">{formatDateFa(method.createdAt)}</td></tr>)}</tbody></table></div><div className="flex items-center justify-between"><span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} روش</span><Pagination page={page} totalPages={totalPages} onChange={setPage} /></div></>}
  </div>;
}
