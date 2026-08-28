"use client";

import { useCallback, useEffect, useState } from "react";
import { Search, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Badge, EmptyState, ErrorBox, Pagination, Spinner, StatCard } from "@/components/ui";
import { formatDateFa, formatNumberFa } from "@/lib/format";
import type { AuditLogEntry } from "@onito/shared-types";

interface AuditRow extends AuditLogEntry {
  user?: { displayName?: string | null; phone?: string | null } | null;
}

export default function AuditLogsPage() {
  const { api } = useAuth();
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [entityKind, setEntityKind] = useState("");
  const [roleSlug, setRoleSlug] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api.auditLogs.list({ page, pageSize: 25, search, entityKind, roleSlug });
      setRows(result.data as AuditRow[]);
      setTotal(result.total);
      setTotalPages(result.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در دریافت لاگ‌ها");
    } finally {
      setLoading(false);
    }
  }, [api, page, search, entityKind, roleSlug]);

  useEffect(() => { void load(); }, [load]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    void load();
  }

  return (
    <div dir="rtl" className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-indigo-100 p-3 text-indigo-700"><ShieldCheck className="h-6 w-6" /></div>
        <div><h1 className="text-2xl font-bold text-slate-900">گزارش فعالیت‌ها</h1><p className="mt-1 text-sm text-slate-500">ثبت تغییرات و عملیات حساس سامانه</p></div>
      </div>
      <StatCard label="تعداد لاگ‌های مطابق فیلتر" value={formatNumberFa(total)} hint="فقط مدیر کل با مجوز audit.read دسترسی دارد" />
      <form onSubmit={submit} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-[240px] flex-1"><Search className="absolute right-3 top-2.5 h-4 w-4 text-slate-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجو در عملیات، موجودیت، شناسه یا IP" className="w-full rounded-lg border border-slate-200 py-2 pl-3 pr-9 text-sm outline-none focus:border-indigo-400" /></div>
        <input value={entityKind} onChange={(e) => setEntityKind(e.target.value)} placeholder="دسته موجودیت" className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400" />
        <input value={roleSlug} onChange={(e) => setRoleSlug(e.target.value)} placeholder="نقش" className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400" />
        <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700" type="submit">جستجو</button>
      </form>
      {error ? <ErrorBox message={error} /> : null}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? <div className="flex justify-center py-16"><Spinner /></div> : rows.length === 0 ? <EmptyState title="لاگی پیدا نشد" /> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-4 py-3">زمان</th><th className="px-4 py-3">کاربر</th><th className="px-4 py-3">عملیات</th><th className="px-4 py-3">دسته</th><th className="px-4 py-3">شناسه</th><th className="px-4 py-3">IP</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row) => <tr key={row.id} className="hover:bg-slate-50"><td className="px-4 py-3 text-xs text-slate-500">{formatDateFa(row.createdAt)}</td><td className="px-4 py-3">{row.user?.displayName || row.user?.phone || "سیستم / حذف‌شده"}<div className="text-xs text-slate-400">{row.roleSlug || "—"}</div></td><td className="px-4 py-3"><Badge tone="blue">{row.action}</Badge></td><td className="px-4 py-3 text-slate-700">{row.entityKind}</td><td className="max-w-[180px] truncate px-4 py-3 font-mono text-xs text-slate-500">{row.entityId || "—"}</td><td className="px-4 py-3 font-mono text-xs text-slate-500">{row.ip || "—"}</td></tr>)}</tbody></table></div>}
      </div>
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </div>
  );
}
