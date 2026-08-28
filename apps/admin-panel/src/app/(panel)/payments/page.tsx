"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, Eye, Undo2 } from "lucide-react";
import type { Payment } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
  statusMeta,
  PAYMENT_STATUS,
  PAYMENT_METHOD,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";

type PaymentRow = Payment & {
  order?: {
    id: string;
    orderNumber: string;
    orderStatus: string;
    paymentStatus: string;
    finalPayableToman: number;
  } | null;
  customer?: {
    id: string;
    user?: { displayName?: string | null; phone?: string | null } | null;
  } | null;
};

const STATUS_OPTIONS = [
  "",
  "pending",
  "under_review",
  "succeeded",
  "failed",
  "refunded",
  "rejected",
];
const METHOD_OPTIONS = ["", "online_gateway", "card_to_card", "wallet", "manual"];

const PAGE_SIZE = 10;

export default function PaymentsPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.payments
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: appliedSearch || undefined,
          status: status || undefined,
          method: method || undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<PaymentRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت پرداخت‌ها");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, appliedSearch, status, method]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  async function refund(id: string) {
    const confirmed = window.confirm("آیا از استرداد این پرداخت مطمئن هستید؟");
    if (!confirmed) return;
    setRefundingId(id);
    setError(null);
    try {
      await api.payments.refund(id);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در استرداد پرداخت");
    } finally {
      setRefundingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">پرداخت‌ها</h1>
        <p className="mt-1 text-xs text-slate-500">بررسی و مدیریت تراکنش‌های پرداخت</p>
      </header>

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی شماره سفارش…"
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
              {opt ? statusMeta(PAYMENT_STATUS, opt).label : "همه وضعیت‌ها"}
            </option>
          ))}
        </select>

        <select
          value={method}
          onChange={(e) => {
            setMethod(e.target.value);
            setPage(1);
          }}
          aria-label="فیلتر روش پرداخت"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          {METHOD_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt ? PAYMENT_METHOD[opt] ?? opt : "همه روش‌ها"}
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
          title="پرداختی یافت نشد"
          description="با تغییر جستجو یا فیلترها دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">سفارش</th>
                  <th className="px-4 py-3 text-start">مشتری</th>
                  <th className="px-4 py-3 text-start">روش</th>
                  <th className="px-4 py-3 text-start">مبلغ</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">تاریخ</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span dir="ltr" className="font-medium text-slate-900">
                        {row.order?.orderNumber ?? "—"}
                      </span>
                    </td>
                    <td className="max-w-40 px-4 py-3">
                      <div className="truncate text-slate-700">
                        {row.customer?.user?.displayName ?? "—"}
                      </div>
                      <div dir="ltr" className="text-start text-[11px] text-slate-400">
                        {row.customer?.user?.phone ?? ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {PAYMENT_METHOD[row.method] ?? row.method}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-900">
                      {formatToman(row.amountToman)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={statusMeta(PAYMENT_STATUS, row.status).tone}>
                        {statusMeta(PAYMENT_STATUS, row.status).label}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {formatDateFa(row.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/payments/${row.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          مشاهده
                        </Link>
                        {row.status === "succeeded" ? (
                          <button
                            type="button"
                            disabled={refundingId === row.id}
                            onClick={() => refund(row.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                          >
                            <Undo2 className="h-3.5 w-3.5" />
                            استرداد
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
              مجموع: {formatNumberFa(total)} پرداخت
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
