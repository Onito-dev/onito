"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Eye, Search } from "lucide-react";
import type { PaymentInstallment } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, formatNumberFa, formatToman, statusMeta, PAYMENT_STATUS } from "@/lib/format";
import { Badge, EmptyState, ErrorBox, Pagination, Spinner } from "@/components/ui";

type InstallmentRow = PaymentInstallment & {
  order?: { id: string; orderNumber: string; paymentStatus: string; orderStatus: string; customer?: { user?: { displayName?: string | null; phone?: string | null } | null } | null } | null;
  orderItem?: { titleFa?: string | null; product?: { titleFa?: string | null } | null } | null;
  paymentPlan?: { nameFa?: string | null; installmentCount?: number | null } | null;
};

const STATUS_OPTIONS = ["", "pending", "under_review", "paid", "overdue", "rejected", "cancelled"];
const PAGE_SIZE = 10;

export default function InstallmentsPage() {
  const { api } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [rows, setRows] = useState<InstallmentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback((targetPage: number) => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const request = overdueOnly
      ? api.installments.overdue({ page: targetPage, pageSize: PAGE_SIZE, search: search || undefined })
      : api.installments.list({ page: targetPage, pageSize: PAGE_SIZE, search: search || undefined, status: status || undefined });
    request.then((res) => {
      if (cancelled) return;
      const paginated = res as unknown as Paginated<InstallmentRow>;
      setRows(paginated.data ?? []);
      setTotal(paginated.total ?? 0);
      setTotalPages(Math.max(1, paginated.totalPages ?? 1));
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت اقساط");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [api, overdueOnly, search, status]);

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  function switchOverdue(value: boolean) {
    setOverdueOnly(value);
    setStatus("");
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">اقساط</h1>
        <p className="mt-1 text-xs text-slate-500">پیگیری اقساط مشتریان و رسیدهای در انتظار بررسی</p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="جستجوی شماره سفارش…" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
        </form>
        <select value={status} disabled={overdueOnly} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="فیلتر وضعیت" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 disabled:bg-slate-100">
          {STATUS_OPTIONS.map((option) => <option key={option} value={option}>{option ? statusMeta(PAYMENT_STATUS, option).label : "همه وضعیت‌ها"}</option>)}
        </select>
        <button type="button" onClick={() => switchOverdue(!overdueOnly)} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${overdueOnly ? "bg-red-600 text-white hover:bg-red-700" : "border border-red-200 bg-white text-red-600 hover:bg-red-50"}`}><AlertTriangle className="h-4 w-4" />{overdueOnly ? "همه اقساط" : "فقط معوق‌ها"}</button>
      </div>

      {error ? <ErrorBox message={error} /> : loading ? <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div> : rows.length === 0 ? <EmptyState title={overdueOnly ? "قسط معوقی وجود ندارد" : "قسطی یافت نشد"} description="با تغییر فیلترها دوباره تلاش کنید." /> : <>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500"><th className="px-4 py-3 text-start">سفارش / مشتری</th><th className="px-4 py-3 text-start">قسط</th><th className="px-4 py-3 text-start">مبلغ</th><th className="px-4 py-3 text-start">سررسید</th><th className="px-4 py-3 text-start">وضعیت</th><th className="px-4 py-3 text-start">عملیات</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row) => <tr key={row.id} className="hover:bg-slate-50"><td className="px-4 py-3"><Link href={`/orders/${row.order?.id ?? ""}`} className="font-medium text-indigo-600 hover:text-indigo-700"><span dir="ltr">{row.order?.orderNumber ?? "—"}</span></Link><div className="mt-0.5 max-w-44 truncate text-xs text-slate-500">{row.order?.customer?.user?.displayName ?? "—"}</div></td><td className="px-4 py-3"><div className="font-medium text-slate-800">{row.dueLabelFa ?? `قسط ${formatNumberFa(row.installmentNumber)}`}</div><div className="mt-0.5 text-[11px] text-slate-400">{row.orderItem?.product?.titleFa ?? row.orderItem?.titleFa ?? row.paymentPlan?.nameFa ?? "—"}</div></td><td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-slate-900">{formatToman(row.amountToman)}</td><td className="whitespace-nowrap px-4 py-3 text-slate-500">{formatDateFa(row.dueAt)}</td><td className="px-4 py-3"><Badge tone={statusMeta(PAYMENT_STATUS, row.status).tone}>{statusMeta(PAYMENT_STATUS, row.status).label}</Badge>{row.paidAt ? <div className="mt-1 text-[11px] text-emerald-600">پرداخت: {formatDateFa(row.paidAt)}</div> : null}</td><td className="px-4 py-3"><Link href={`/orders/${row.order?.id ?? ""}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"><Eye className="h-3.5 w-3.5" />مشاهده سفارش</Link></td></tr>)}</tbody></table>
        </div>
        <div className="flex items-center justify-between"><span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} قسط</span><Pagination page={page} totalPages={totalPages} onChange={setPage} /></div>
      </>}
    </div>
  );
}
