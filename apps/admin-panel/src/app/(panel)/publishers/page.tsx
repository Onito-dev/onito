"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, ExternalLink } from "lucide-react";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatNumberFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";

interface PublisherRow {
  id: string;
  slug: string;
  nameFa: string;
  nameEn?: string | null;
  city?: string | null;
  status: string;
  isVerified: boolean;
  sharePercent: number;
  contactPerson?: string | null;
}

const PAGE_SIZE = 10;

export default function PublishersPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<PublisherRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.publishers
        .list({ page: targetPage, pageSize: PAGE_SIZE, search: appliedSearch || undefined })
        .then((res) => {
          const paginated = res as unknown as Paginated<PublisherRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت ناشران");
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
        <h1 className="text-xl font-bold text-slate-900">ناشران</h1>
        <p className="mt-1 text-xs text-slate-500">مدیریت ناشران فروشگاه</p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="جستجوی نام ناشر…" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
        </form>
      </div>

      {error ? <ErrorBox message={error} /> : loading ? (
        <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>
      ) : rows.length === 0 ? (
        <EmptyState title="ناشری یافت نشد" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">ناشر</th>
                  <th className="px-4 py-3 text-start">شهر</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">تأیید</th>
                  <th className="px-4 py-3 text-start">سهم٪</th>
                  <th className="px-4 py-3 text-start">تماس</th>
                  <th className="px-4 py-3 text-start"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50">
                    <td className="max-w-48 px-4 py-3">
                      <div className="truncate font-medium text-slate-900">{row.nameFa}</div>
                      {row.nameEn ? <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">{row.nameEn}</div> : null}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{row.city ?? "—"}</td>
                    <td className="px-4 py-3">
                      <Badge tone={row.status === "active" ? "green" : row.status === "suspended" ? "red" : "slate"}>
                        {row.status === "active" ? "فعال" : row.status === "suspended" ? "معلق" : row.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {row.isVerified ? <Badge tone="green">تأیید شده</Badge> : <Badge tone="amber">در انتظار</Badge>}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-800">{row.sharePercent}%</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{row.contactPerson ?? "—"}</td>
                    <td className="px-4 py-3">
                      <Link href={`/publishers/${row.id}`} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50">
                        جزئیات<ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} ناشر</span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
