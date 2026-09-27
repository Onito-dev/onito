"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, Eye, ShieldCheck } from "lucide-react";
import type { AuditLogEntry } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, formatNumberFa } from "@/lib/format";
import {
  Badge,
  Spinner,
  ErrorBox,
  EmptyState,
  Pagination,
  Modal,
  Field,
  inputCls,
  ghostBtn,
} from "@/components/ui";

type AuditRow = AuditLogEntry & {
  user?: { id: string; displayName?: string | null; phone?: string | null } | null;
};

const PAGE_SIZE = 20;

/** `ACTION_KIND` reads nicely as "عملیات · مورد" in the date column. */
function prettyJson(value: unknown): string {
  if (value === null || value === undefined) return "—";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function changedKeys(entry: AuditRow): string[] {
  const before = (entry.previousValue ?? {}) as Record<string, unknown>;
  const after = (entry.newValue ?? {}) as Record<string, unknown>;
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])
  );
}

export default function AuditLogsPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [entityKind, setEntityKind] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<AuditRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detail, setDetail] = useState<AuditRow | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.auditLogs
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: appliedSearch || undefined,
          entityKind: entityKind || undefined,
          action: action || undefined,
          from: from ? new Date(from).toISOString() : undefined,
          to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<AuditRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت رویدادها");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, appliedSearch, entityKind, action, from, to]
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
        <h1 className="text-xl font-bold text-slate-900">گزارش رویدادها</h1>
        <p className="mt-1 text-xs text-slate-500">
          ردپای تغییرات حساس سیستم — فقط خواندنی و بدون امکان ویرایش
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی نوع عملیات یا مورد…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </form>

        <input
          value={action}
          onChange={(e) => {
            setAction(e.target.value.trim());
            setPage(1);
          }}
          placeholder="عملیات (مثلاً REFUND_PAYMENT)"
          dir="ltr"
          className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />

        <input
          value={entityKind}
          onChange={(e) => {
            setEntityKind(e.target.value.trim());
            setPage(1);
          }}
          placeholder="مورد (مثلاً Order)"
          dir="ltr"
          className="w-40 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />

        <input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
          aria-label="از تاریخ"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
          aria-label="تا تاریخ"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        />
      </div>

      {error ? <ErrorBox message={error} /> : null}

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="رویدادی یافت نشد"
          description="با تغییر جستجو یا بازهٔ زمانی دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">عملیات</th>
                  <th className="px-4 py-3 text-start">مورد</th>
                  <th className="px-4 py-3 text-start">کاربر</th>
                  <th className="px-4 py-3 text-start">نقش</th>
                  <th className="px-4 py-3 text-start">فیلدهای تغییر‌یافته</th>
                  <th className="px-4 py-3 text-start">زمان</th>
                  <th className="px-4 py-3 text-start"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const keys = changedKeys(row);
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <span
                          dir="ltr"
                          className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                        >
                          {row.action}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-slate-800">{row.entityKind}</span>
                        {row.entityId ? (
                          <div
                            className="font-mono text-[10px] text-slate-400"
                            title={row.entityId}
                          >
                            {row.entityId.slice(0, 8)}…
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {row.user?.displayName ?? row.user?.phone ?? "سیستم"}
                      </td>
                      <td className="px-4 py-3">
                        {row.roleSlug ? (
                          <Badge tone="slate">{row.roleSlug}</Badge>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {keys.length ? (
                          <div className="flex max-w-64 flex-wrap gap-1">
                            {keys.slice(0, 4).map((key) => (
                              <span
                                key={key}
                                dir="ltr"
                                className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] text-amber-700 ring-1 ring-amber-200 ring-inset"
                              >
                                {key}
                              </span>
                            ))}
                            {keys.length > 4 ? (
                              <span className="text-[11px] text-slate-400">
                                +{formatNumberFa(keys.length - 4)}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatDateFa(row.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setDetail(row)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          جزئیات
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} رویداد
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title="جزئیات رویداد"
        wide
      >
        {detail ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
              <span dir="ltr" className="font-mono text-slate-800">
                {detail.action}
              </span>
              <span>·</span>
              <span>
                {detail.entityKind}
                {detail.entityId ? ` / ${detail.entityId.slice(0, 8)}…` : ""}
              </span>
              <span>·</span>
              <span>{detail.user?.displayName ?? detail.user?.phone ?? "سیستم"}</span>
              <span>·</span>
              <span>{formatDateFa(detail.createdAt)}</span>
              {detail.ip ? (
                <>
                  <span>·</span>
                  <span dir="ltr" className="font-mono">
                    {detail.ip}
                  </span>
                </>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="مقدار قبلی">
                <pre
                  dir="ltr"
                  className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100"
                >
                  {prettyJson(detail.previousValue)}
                </pre>
              </Field>
              <Field label="مقدار جدید">
                <pre
                  dir="ltr"
                  className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100"
                >
                  {prettyJson(detail.newValue)}
                </pre>
              </Field>
            </div>

            <div className="flex justify-end pt-1">
              <button type="button" onClick={() => setDetail(null)} className={ghostBtn}>
                بستن
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
