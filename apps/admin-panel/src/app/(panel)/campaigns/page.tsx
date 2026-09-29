"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, Plus, Rocket, Eye, Pencil, XCircle } from "lucide-react";
import type { Campaign } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
  statusMeta,
  CAMPAIGN_STATUS,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination, Modal } from "@/components/ui";

type CampaignRow = Campaign & {
  publisher?: { id: string; nameFa: string; slug: string } | null;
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

export default function CampaignsPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<CampaignRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CampaignRow | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.campaigns
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: appliedSearch || undefined,
          status: status || undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<CampaignRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت کمپین‌ها");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, appliedSearch, status]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  async function publish(id: string) {
    setPublishingId(id);
    setError(null);
    try {
      await api.campaigns.publish(id);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در انتشار کمپین");
    } finally {
      setPublishingId(null);
    }
  }

  const canPublish = (row: CampaignRow) =>
    row.status === "draft" || row.status === "scheduled";

  // "Delete" is a soft cancel on the server: the row stays for audit/orders
  // but leaves the public catalog.
  const canCancel = (row: CampaignRow) => row.status !== "cancelled";

  async function confirmCancel() {
    if (!cancelTarget) return;
    setCancelBusy(true);
    setCancelError(null);
    try {
      await api.campaigns.remove(cancelTarget.id);
      setCancelTarget(null);
      fetchPage(page);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : "خطا در حذف کمپین");
    } finally {
      setCancelBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">کمپین‌ها</h1>
          <p className="mt-1 text-xs text-slate-500">
            مدیریت کمپین‌های کیک‌استارتر و پیش‌سفارش
          </p>
        </div>
        <Link
          href="/campaigns/new"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          کمپین جدید
        </Link>
      </header>

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی عنوان کمپین…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </form>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="فیلتر وضعیت"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt ? statusMeta(CAMPAIGN_STATUS, opt).label : "همه وضعیت‌ها"}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="کمپینی یافت نشد"
          description="با تغییر جستجو یا فیلترها دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">کمپین</th>
                  <th className="px-4 py-3 text-start">ناشر</th>
                  <th className="px-4 py-3 text-start">هدف</th>
                  <th className="px-4 py-3 text-start">جمع‌شده</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">تاریخ ایجاد</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50">
                    <td className="max-w-64 px-4 py-3">
                      <div className="truncate font-medium text-slate-900">
                        {row.titleFa}
                      </div>
                      <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">
                        {row.slug}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {row.publisher?.nameFa ?? "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-900">
                      {formatToman(row.goalToman)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-emerald-600">
                      {formatToman(row.raisedToman)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={statusMeta(CAMPAIGN_STATUS, row.status).tone}>
                        {statusMeta(CAMPAIGN_STATUS, row.status).label}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {formatDateFa(row.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/campaigns/${row.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          مشاهده
                        </Link>
                        <Link
                          href={`/campaigns/${row.id}/edit`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          ویرایش
                        </Link>
                        {canPublish(row) ? (
                          <button
                            type="button"
                            disabled={publishingId === row.id}
                            onClick={() => publish(row.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-700 disabled:opacity-60"
                          >
                            <Rocket className="h-3.5 w-3.5" />
                            انتشار
                          </button>
                        ) : null}
                        {canCancel(row) ? (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelTarget(row);
                              setCancelError(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            حذف
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} کمپین
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      <Modal
        open={cancelTarget !== null}
        onClose={() => !cancelBusy && setCancelTarget(null)}
        title="حذف (لغو) کمپین"
      >
        <div className="space-y-3 text-sm">
          <p className="text-slate-600">
            آیا از حذف کمپین «{cancelTarget?.titleFa}» اطمینان دارید؟ کمپین
            <span className="mx-1 font-semibold text-slate-800">لغو شده</span>
            می‌شود، از فروشگاه حذف می‌شود و دیگر در استورفرانت نمایش داده نمی‌شود؛
            سابقهٔ سفارش‌ها و گزارش‌ها دست‌نخورده می‌ماند.
          </p>
          {cancelError ? <ErrorBox message={cancelError} /> : null}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={cancelBusy}
              onClick={() => setCancelTarget(null)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={cancelBusy}
              onClick={confirmCancel}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
            >
              {cancelBusy ? "در حال حذف…" : "حذف کمپین"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
