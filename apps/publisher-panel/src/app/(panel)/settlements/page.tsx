"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
  statusMeta,
  SETTLEMENT_STATUS,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";

interface SettlementRow {
  id: string;
  periodStart: string;
  periodEnd: string;
  grossSalesToman: number;
  discountsToman: number;
  refundsToman: number;
  netSalesToman: number;
  publisherShareToman: number;
  storeShareToman: number;
  finalAmountToman: number;
  status: string;
  paidAt?: string | null;
  notes?: string | null;
}

const PAGE_SIZE = 10;

export default function SettlementsPage() {
  const { api } = useAuth();

  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<SettlementRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.settlements
        .list({ page: targetPage, pageSize: PAGE_SIZE })
        .then((res) => {
          const paginated = res as unknown as Paginated<SettlementRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(
              err instanceof Error ? err.message : "خطا در دریافت تسویه‌ها"
            );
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

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">تسویه‌ها</h1>
        <p className="mt-1 text-xs text-slate-500">
          سوابق تسویه سهم شما از فروش دوره‌ها
        </p>
      </header>

      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="تسویه‌ای یافت نشد"
          description="هنوز تسویه‌ای برای شما ثبت نشده است."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">دوره</th>
                  <th className="px-4 py-3 text-start">فروش ناخالص</th>
                  <th className="px-4 py-3 text-start">فروش خالص</th>
                  <th className="px-4 py-3 text-start">سهم شما</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">تاریخ پرداخت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {formatDateFa(row.periodStart)} — {formatDateFa(row.periodEnd)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">
                      {formatToman(row.grossSalesToman)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">
                      {formatToman(row.netSalesToman)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums font-medium text-slate-900">
                      {formatToman(row.publisherShareToman)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={statusMeta(SETTLEMENT_STATUS, row.status).tone}>
                        {statusMeta(SETTLEMENT_STATUS, row.status).label}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {row.paidAt ? formatDateFa(row.paidAt) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} تسویه
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
