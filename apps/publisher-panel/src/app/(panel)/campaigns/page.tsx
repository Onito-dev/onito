"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Eye, Search, Target, XCircle } from "lucide-react";
import type { Campaign } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  CAMPAIGN_STATUS,
  formatDateFa,
  formatNumberFa,
  formatToman,
  statusMeta,
} from "@/lib/format";
import { Badge, EmptyState, ErrorBox, Pagination, Spinner } from "@/components/ui";

type CampaignRow = Campaign & {
  product?: { id: string; titleFa: string; slug: string; coverUrl?: string | null } | null;
  _count?: { tiers: number; orderItems: number } | null;
};

const STATUS_OPTIONS = [
  "",
  "draft",
  "scheduled",
  "active",
  "successfully_funded",
  "ended",
  "failed",
  "cancelled",
  "fulfilled",
];
const PAGE_SIZE = 10;

export default function PublisherCampaignsPage() {
  const { api } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<CampaignRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.campaigns
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: search || undefined,
          status: status || undefined,
        })
        .then((res) => {
          if (cancelled) return;
          const paginated = res as unknown as Paginated<CampaignRow>;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت کمپین‌ها");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, search, status]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  async function cancelCampaign(row: CampaignRow) {
    if (!window.confirm(`کمپین «${row.titleFa}» لغو شود؟`)) return;
    setCancellingId(row.id);
    setError(null);
    try {
      await api.campaigns.remove(row.id);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در لغو کمپین");
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">کمپین‌های من</h1>
        <p className="mt-1 text-xs text-slate-500">
          مشاهده وضعیت، پیشرفت و آمار کمپین‌های متعلق به شما
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="جستجوی عنوان کمپین…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
          />
        </form>
        <select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          aria-label="فیلتر وضعیت"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-sky-500"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option ? statusMeta(CAMPAIGN_STATUS, option).label : "همه وضعیت‌ها"}
            </option>
          ))}
        </select>
      </div>

      {error ? <ErrorBox message={error} /> : null}
      {loading ? (
        <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>
      ) : rows.length === 0 ? (
        <EmptyState title="کمپینی یافت نشد" description="با تغییر جستجو یا فیلترها دوباره تلاش کنید." />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">کمپین</th>
                  <th className="px-4 py-3 text-start">محصول</th>
                  <th className="px-4 py-3 text-start">پیشرفت</th>
                  <th className="px-4 py-3 text-start">حامیان</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const progress = row.goalToman > 0 ? (row.raisedToman / row.goalToman) * 100 : 0;
                  const canCancel = !["cancelled", "ended", "failed", "fulfilled"].includes(row.status);
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-slate-50">
                      <td className="max-w-64 px-4 py-3">
                        <div className="truncate font-medium text-slate-900">{row.titleFa}</div>
                        <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">{row.slug}</div>
                      </td>
                      <td className="max-w-48 px-4 py-3 text-slate-600">
                        <div className="truncate">{row.product?.titleFa ?? "—"}</div>
                      </td>
                      <td className="min-w-48 px-4 py-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="tabular-nums text-slate-700">{formatToman(row.raisedToman)}</span>
                          <span className="font-semibold text-sky-600">{formatNumberFa(Math.round(progress))}٪</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">هدف: {formatToman(row.goalToman)}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        <span className="inline-flex items-center gap-1"><Target className="h-3.5 w-3.5 text-slate-400" />{formatNumberFa(row._count?.orderItems ?? 0)}</span>
                      </td>
                      <td className="px-4 py-3"><Badge tone={statusMeta(CAMPAIGN_STATUS, row.status).tone}>{statusMeta(CAMPAIGN_STATUS, row.status).label}</Badge></td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Link href={`/campaigns/${row.id}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"><Eye className="h-3.5 w-3.5" />مشاهده</Link>
                          {canCancel ? <button type="button" disabled={cancellingId === row.id} onClick={() => cancelCampaign(row)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"><XCircle className="h-3.5 w-3.5" />لغو</button> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} کمپین</span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
      <div className="mt-4 text-[11px] text-slate-400">آخرین به‌روزرسانی: {formatDateFa(new Date())}</div>
    </div>
  );
}
