"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, ExternalLink, UserPlus } from "lucide-react";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatNumberFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination, primaryBtn } from "@/components/ui";

interface CustomerRow {
  id: string;
  totalOrders: number;
  totalSpentToman: number;
  firstOrderAt?: string | null;
  lastOrderAt?: string | null;
  user?: { id: string; phone?: string | null; displayName?: string | null; fullName?: string | null } | null;
  tagLinks?: Array<{ tag: { slug: string; nameFa: string } }>;
}

const PAGE_SIZE = 10;

export default function CustomersPage() {
  const { api, me } = useAuth();
  const canCreate = Boolean(me?.roles.some(role => ["admin", "super_admin"].includes(role)) ||
    me?.permissions.includes("orders.create"));

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.customers
        .list({ page: targetPage, pageSize: PAGE_SIZE, search: appliedSearch || undefined })
        .then((res) => {
          const paginated = res as unknown as Paginated<CustomerRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت مشتریان");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => { cancelled = true; };
    },
    [api, appliedSearch]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">مشتریان</h1>
        <p className="mt-1 text-xs text-slate-500">مدیریت اطلاعات CRM مشتریان فروشگاه</p>
      </header>

      {canCreate && (
        <Link href="/customers/new" className={`${primaryBtn} mb-4 inline-flex items-center gap-2`}>
          <UserPlus className="h-4 w-4" /> افزودن مشتری جدید
        </Link>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="جستجو با نام، موبایل یا ایمیل…" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
        </form>
      </div>

      {error ? <ErrorBox message={error} /> : loading ? (
        <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>
      ) : rows.length === 0 ? (
        <EmptyState title="مشتری یافت نشد" description="با تغییر جستجو دوباره تلاش کنید." />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">نام / موبایل</th>
                  <th className="px-4 py-3 text-start">سفارش‌ها</th>
                  <th className="px-4 py-3 text-start">مجموع خرید</th>
                  <th className="px-4 py-3 text-start">تگ‌ها</th>
                  <th className="px-4 py-3 text-start">اولین سفارش</th>
                  <th className="px-4 py-3 text-start"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50">
                    <td className="max-w-44 px-4 py-3">
                      {/* The CRM list is about identity: real name first. */}
                      <div className="truncate font-medium text-slate-900">
                        {row.user?.fullName || row.user?.displayName || "—"}
                      </div>
                      {row.user?.phone ? <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">{row.user.phone}</div> : null}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{formatNumberFa(row.totalOrders)}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-900">{formatToman(row.totalSpentToman)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {row.tagLinks?.map((tl) => (
                          <Badge key={tl.tag.slug} tone="blue">{tl.tag.nameFa}</Badge>
                        ))}
                        {(!row.tagLinks || row.tagLinks.length === 0) && <span className="text-xs text-slate-400">—</span>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">{row.firstOrderAt ? new Date(row.firstOrderAt).toLocaleDateString("fa-IR") : "—"}</td>
                    <td className="px-4 py-3">
                      <Link href={`/customers/${row.id}`} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50">
                        جزئیات<ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} مشتری</span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
