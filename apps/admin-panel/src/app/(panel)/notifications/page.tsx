"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, CheckCircle2 } from "lucide-react";
import type { Notification } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";

const PAGE_SIZE = 15;

const TYPE_LABELS: Record<string, { label: string; tone: "blue" | "green" | "amber" | "red" }> = {
  new_order: { label: "سفارش جدید", tone: "blue" },
  receipt_uploaded: { label: "رسید رسید", tone: "amber" },
  payment_approved: { label: "پرداخت تأیید شد", tone: "green" },
  payment_rejected: { label: "پرداخت رد شد", tone: "red" },
  installment_paid: { label: "قسط پرداخت شد", tone: "green" },
  refund: { label: "برگشت وجه", tone: "red" },
  shipment: { label: "ارسال", tone: "blue" },
};

export default function NotificationsPage() {
  const { api } = useAuth();

  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<Notification[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.notifications
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          isRead: unreadOnly ? "false" : undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<Notification>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت اعلان‌ها");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, unreadOnly]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  async function markRead(id: string) {
    setMarkingId(id);
    setError(null);
    try {
      await api.notifications.markRead(id);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در علامت‌گذاری اعلان");
    } finally {
      setMarkingId(null);
    }
  }

  async function markAllRead() {
    setMarkingAll(true);
    setError(null);
    try {
      await api.notifications.markAllRead();
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در علامت‌گذاری اعلان‌ها");
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">اعلان‌ها</h1>
          <p className="mt-1 text-xs text-slate-500">
            اعلان‌های رویدادهای سفارش، پرداخت و ارسال
          </p>
        </div>
        <button
          type="button"
          disabled={markingAll}
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
        >
          <CheckCheck className="h-4 w-4" />
          {markingAll ? "در حال علامت‌گذاری…" : "خواندن همه"}
        </button>
      </header>

      {/* Filter */}
      <div className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setUnreadOnly(!unreadOnly);
            setPage(1);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
            unreadOnly
              ? "border-indigo-300 bg-indigo-50 text-indigo-700"
              : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          <Bell className="h-4 w-4" />
          خوانده‌نشده
        </button>
      </div>

      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="اعلانی یافت نشد"
          description={unreadOnly ? "همه اعلان‌ها خوانده شده‌اند." : "هنوز اعلانی دریافت نشده است."}
        />
      ) : (
        <>
          <div className="space-y-2">
            {rows.map((row) => {
              const meta = TYPE_LABELS[row.type] ?? { label: row.type, tone: "blue" as const };
              const isMarking = markingId === row.id;
              return (
                <div
                  key={row.id}
                  className={`flex items-start gap-3 rounded-xl border p-4 shadow-sm transition-colors ${
                    row.isRead
                      ? "border-slate-200 bg-white"
                      : "border-indigo-200 bg-indigo-50/40"
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {row.isRead ? (
                      <CheckCircle2 className="h-5 w-5 text-slate-300" />
                    ) : (
                      <Bell className="h-5 w-5 text-indigo-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <span className="text-xs text-slate-400">
                        {formatDateFa(row.createdAt)}
                      </span>
                      {!row.isRead && (
                        <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                      )}
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-900">
                      {row.titleFa}
                    </div>
                    {row.bodyFa && (
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                        {row.bodyFa}
                      </p>
                    )}
                  </div>
                  {!row.isRead && (
                    <button
                      type="button"
                      disabled={isMarking}
                      onClick={() => markRead(row.id)}
                      className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60"
                    >
                      {isMarking ? "…" : "خواندم"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {total} اعلان
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
