"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import type { Notification } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, formatNumberFa } from "@/lib/format";
import { Badge, EmptyState, ErrorBox, Pagination, Spinner } from "@/components/ui";

const PAGE_SIZE = 15;

export default function NotificationsPage() {
  const { api } = useAuth();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Notification[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const load = useCallback((targetPage: number) => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      api.notifications.list({ page: targetPage, pageSize: PAGE_SIZE, isRead: unreadOnly ? "false" : undefined }),
      api.notifications.unreadCount(),
    ]).then(([listResult, countResult]) => {
      if (cancelled) return;
      const paginated = listResult as unknown as Paginated<Notification>;
      setRows(paginated.data ?? []);
      setTotal(paginated.total ?? 0);
      setTotalPages(Math.max(1, paginated.totalPages ?? 1));
      setUnreadCount((countResult as { count?: number }).count ?? 0);
    }).catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت اعلان‌ها"); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [api, unreadOnly]);

  useEffect(() => load(page), [load, page]);

  async function markRead(id: string) {
    setActingId(id);
    try { await api.notifications.markRead(id); load(page); } catch (err) { setError(err instanceof Error ? err.message : "خطا در خواندن اعلان"); } finally { setActingId(null); }
  }

  async function markAllRead() {
    setActingId("all");
    try { await api.notifications.markAllRead(); load(page); } catch (err) { setError(err instanceof Error ? err.message : "خطا در خواندن اعلان‌ها"); } finally { setActingId(null); }
  }

  return <div className="mx-auto max-w-4xl"><header className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold text-slate-900">اعلان‌ها</h1><p className="mt-1 text-xs text-slate-500">پیام‌های خودکار سیستم برای فعالیت‌های مهم پنل</p></div>{unreadCount > 0 ? <button type="button" disabled={actingId === "all"} onClick={markAllRead} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"><CheckCheck className="h-4 w-4" />خواندن همه ({formatNumberFa(unreadCount)})</button> : null}</header><div className="mb-4 flex items-center gap-2"><button type="button" onClick={() => { setUnreadOnly(false); setPage(1); }} className={`rounded-lg px-3 py-2 text-sm font-semibold ${!unreadOnly ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>همه اعلان‌ها</button><button type="button" onClick={() => { setUnreadOnly(true); setPage(1); }} className={`rounded-lg px-3 py-2 text-sm font-semibold ${unreadOnly ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>خوانده‌نشده <Badge tone="amber">{formatNumberFa(unreadCount)}</Badge></button></div>{error ? <div className="mb-4"><ErrorBox message={error} /></div> : null}{loading ? <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div> : rows.length === 0 ? <EmptyState title={unreadOnly ? "اعلان خوانده‌نشده‌ای نیست" : "اعلانی وجود ندارد"} description="اعلان‌های سفارش، پرداخت و ارسال در اینجا نمایش داده می‌شوند." /> : <><div className="space-y-2">{rows.map((row) => <article key={row.id} className={`rounded-xl border p-4 shadow-sm transition-colors ${row.isRead ? "border-slate-200 bg-white" : "border-indigo-200 bg-indigo-50/50"}`}><div className="flex items-start gap-3"><div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${row.isRead ? "bg-slate-100 text-slate-400" : "bg-indigo-100 text-indigo-600"}`}><Bell className="h-4 w-4" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-slate-800">{row.titleFa}</h2>{!row.isRead ? <Badge tone="blue">جدید</Badge> : null}</div>{row.bodyFa ? <p className="mt-1 text-sm leading-6 text-slate-600">{row.bodyFa}</p> : null}<div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-400"><span>{formatDateFa(row.createdAt)}</span>{row.entityKind ? <span>{row.entityKind}</span> : null}{row.entityId ? <span dir="ltr">{row.entityId.slice(0, 8)}…</span> : null}</div></div>{!row.isRead ? <button type="button" disabled={actingId === row.id} onClick={() => markRead(row.id)} className="shrink-0 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-60">خواندم</button> : null}</div></article>)}</div><div className="flex items-center justify-between"><span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} اعلان</span><Pagination page={page} totalPages={totalPages} onChange={setPage} /></div></>}</div>;
}
