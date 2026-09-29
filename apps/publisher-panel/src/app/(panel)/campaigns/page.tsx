"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Megaphone,
  Plus,
  Rocket,
  Pencil,
  XCircle,
  ExternalLink,
} from "lucide-react";
import type { Campaign } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
} from "@/lib/format";
import { statusMeta, CAMPAIGN_STATUS } from "@/lib/campaign-format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";

const PAGE_SIZE = 10;

export default function CampaignsPage() {
  const { api } = useAuth();

  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Campaign[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.campaigns
        .list({ page: targetPage, pageSize: PAGE_SIZE })
        .then((res) => {
          const paginated = res as unknown as Paginated<Campaign>;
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
    [api]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  async function act(id: string, action: "publish" | "remove") {
    setActingId(id);
    setError(null);
    try {
      if (action === "publish") {
        await api.campaigns.publish(id);
      } else {
        await api.campaigns.remove(id);
      }
      fetchPage(page);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "خطا در عملیات کمپین");
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">کمپین‌ها</h1>
          <p className="mt-1 text-xs text-slate-500">
            کمپین‌های پیش‌خرید شما — ایجاد، انتشار و لغو
          </p>
        </div>
        <Link
          href="/campaigns/new"
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-700"
        >
          <Plus className="h-4 w-4" />
          کمپین جدید
        </Link>
      </header>

      {error ? <ErrorBox message={error} /> : null}

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="کمپینی یافت نشد"
          description="هنوز کمپینی برای شما ثبت نشده است."
        />
      ) : (
        <>
          <div className="space-y-3">
            {rows.map((row) => {
              const meta = statusMeta(CAMPAIGN_STATUS, row.status);
              const acting = actingId === row.id;
              const canPublish = row.status === "draft" || row.status === "scheduled";
              const canCancel =
                row.status === "draft" ||
                row.status === "scheduled" ||
                row.status === "active";
              return (
                <div
                  key={row.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/campaigns/${row.id}`}
                        className="inline-flex items-center gap-1 text-sm font-bold text-slate-900 hover:text-sky-700"
                      >
                        <Megaphone className="h-4 w-4 text-slate-400" />
                        {row.titleFa}
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                      </Link>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/campaigns/${row.id}/edit`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        ویرایش
                      </Link>
                      {canPublish ? (
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => act(row.id, "publish")}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <Rocket className="h-3.5 w-3.5" />
                          انتشار
                        </button>
                      ) : null}
                      {canCancel ? (
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => act(row.id, "remove")}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          لغو
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3 text-xs text-slate-600 sm:grid-cols-4">
                    <div>
                      <div className="text-slate-400">هدف</div>
                      <div className="font-semibold text-slate-800 tabular-nums">
                        {formatToman(row.goalToman)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">جمع‌شده</div>
                      <div className="font-semibold text-slate-800 tabular-nums">
                        {formatToman(row.raisedToman)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">قیمت پایه</div>
                      <div className="font-semibold text-slate-800 tabular-nums">
                        {formatToman(row.basePriceToman)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">پایان</div>
                      <div className="font-semibold text-slate-800">
                        {formatDateFa(row.endDate)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} کمپین
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
