"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import type { PaymentInstallment } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatDateFa, formatNumberFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";

const STATUS_OPTIONS = [
  "",
  "pending",
  "under_review",
  "paid",
  "overdue",
];

const PAGE_SIZE = 10;

export default function InstallmentsPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<PaymentInstallment[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      const fetcher = overdueOnly
        ? api.installments.overdue({ page: targetPage, pageSize: PAGE_SIZE, search: appliedSearch || undefined })
        : api.installments.list({ page: targetPage, pageSize: PAGE_SIZE, search: appliedSearch || undefined, status: status || undefined });
      fetcher
        .then((res) => {
          const paginated = res as unknown as Paginated<PaymentInstallment>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت اقساط");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, appliedSearch, status, overdueOnly]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  async function verify(id: string, approve: boolean) {
    setVerifyingId(id);
    setError(null);
    try {
      await api.installments.verify(id, { action: approve ? "approve" : "reject" });
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در تأیید قسط");
    } finally {
      setVerifyingId(null);
    }
  }

  const statusMeta = (s: string) => {
    switch (s) {
      case "paid": return { label: "پرداخت شده", tone: "green" as const };
      case "under_review": return { label: "در حال بررسی", tone: "blue" as const };
      case "overdue": return { label: "سرریز شده", tone: "red" as const };
      default: return { label: "در انتظار", tone: "amber" as const };
    }
  };

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">اقساط</h1>
        <p className="mt-1 text-xs text-slate-500">
          مدیریت اقساط پرداخت مشتریان و تأیید رسیدهای قسط
        </p>
      </header>

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی قسط…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </form>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOverdueOnly(false);
            setPage(1);
          }}
          aria-label="فیلتر وضعیت قسط"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s ? statusMeta(s).label : "همه وضعیت‌ها"}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => {
            setOverdueOnly(!overdueOnly);
            setPage(1);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
            overdueOnly
              ? "border-red-300 bg-red-50 text-red-700"
              : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          سرریز شده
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
          title="قسطی یافت نشد"
          description="با تغییر جستجو یا فیلترها دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">سفارش</th>
                  <th className="px-4 py-3 text-start">قسط</th>
                  <th className="px-4 py-3 text-start">مبلغ</th>
                  <th className="px-4 py-3 text-start">سررسید</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">تاریخ پرداخت</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const meta = statusMeta(row.status);
                  const isVerifying = verifyingId === row.id;
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {row.orderId.slice(0, 8)}…
                      </td>
                      <td className="px-4 py-3 text-slate-800">
                        قسط {formatNumberFa(row.installmentNumber)}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold text-slate-900">
                        {formatToman(row.amountToman)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDateFa(row.dueAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDateFa(row.paidAt)}
                      </td>
                      <td className="px-4 py-3">
                        {row.status === "under_review" ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isVerifying}
                              onClick={() => verify(row.id, true)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-600 transition-colors hover:bg-emerald-50 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              تأیید
                            </button>
                            <button
                              type="button"
                              disabled={isVerifying}
                              onClick={() => verify(row.id, false)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              رد
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} قسط
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
