"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import InstallmentReceiptActions, { type PendingInstallmentReceipt } from "@/components/InstallmentReceiptActions";
import { EmptyState, ErrorBox, Pagination, Spinner } from "@/components/ui";
import { formatNumberFa, formatToman } from "@/lib/format";

interface ReceiptOrder {
  id: string;
  orderNumber: string;
  recipientName?: string | null;
  customer?: { user?: { displayName?: string | null; phone?: string | null } } | null;
  installments?: PendingInstallmentReceipt[];
  payments: {
    id: string;
    amountToman: number;
    receiptImageUrl?: string | null;
    installments?: { id: string }[];
  }[];
}

export default function ReceiptsPage() {
  const { api, me } = useAuth();
  const [rows, setRows] = useState<ReceiptOrder[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [states, setStates] = useState<Record<string, { busy?: boolean; result?: string; error?: string }>>({});
  const inFlight = useRef(new Set<string>());
  const canVerify = me?.permissions.includes("payments.verify") ||
    me?.roles.some((role) => role === "admin" || role === "super_admin");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.orders.pendingReceipts({ page, pageSize: 10, search: query || undefined })
      .then((res) => {
        if (cancelled) return;
        const data = res as unknown as Paginated<ReceiptOrder>;
        setRows(data.data ?? []);
        setTotalPages(Math.max(1, data.totalPages ?? 1));
        setStates({});
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت رسیدها");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [api, page, query, revision]);

  const verifyOrder = useCallback(async (id: string, action: "approve" | "reject") => {
    if (inFlight.current.has(id) || states[id]?.result) return;
    inFlight.current.add(id);
    setStates((prev) => ({ ...prev, [id]: { busy: true } }));
    try {
      await api.orders.verifyReceipt(id, { action });
      setStates((prev) => ({ ...prev, [id]: {
        result: action === "approve" ? "رسید سفارش تأیید شد" : "رسید سفارش رد شد",
      } }));
    } catch (err) {
      setStates((prev) => ({ ...prev, [id]: {
        error: err instanceof Error ? err.message : "خطا در بررسی رسید سفارش",
      } }));
    } finally {
      inFlight.current.delete(id);
    }
  }, [api, states]);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">بررسی و تأیید رسیدها</h1>
          <p className="mt-1 text-xs text-slate-500">رسید سفارش‌ها و تمام اقساط در انتظار بررسی</p>
        </div>
        <button type="button" disabled={loading} onClick={() => setRevision((v) => v + 1)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs disabled:opacity-50">
          بروزرسانی
        </button>
      </header>
      <form onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(search.trim()); }}>
        <input value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="جستجو با شماره سفارش، نام یا موبایل گیرنده…" aria-label="جستجوی رسیدها"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
      </form>
      {error ? <ErrorBox message={error} /> : loading ? (
        <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>
      ) : rows.length === 0 ? (
        <EmptyState title="رسیدی در انتظار بررسی نیست" description="رسیدهای جدید سفارش‌ها و اقساط اینجا نمایش داده می‌شوند." />
      ) : rows.map((row) => {
        const direct = row.payments.filter((p) => !p.installments?.length && p.receiptImageUrl);
        const state = states[row.id] ?? {};
        return (
          <section key={row.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
              <Link href={`/orders/${row.id}`} className="font-bold text-indigo-700">{row.orderNumber}</Link>
              <span>{row.customer?.user?.displayName ?? row.recipientName ?? "—"}</span>
              <span dir="ltr" className="text-xs text-slate-500">{row.customer?.user?.phone}</span>
            </div>
            {!!row.installments?.length && (
              <div>
                <h2 className="text-xs font-semibold text-violet-700">رسید اقساط ({formatNumberFa(row.installments.length)})</h2>
                <InstallmentReceiptActions key={revision} installments={row.installments} />
              </div>
            )}
            {!!direct.length && (
              <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-xs">
                {direct.map((payment) => (
                  <div key={payment.id} className="flex flex-wrap items-center gap-3">
                    <span>{formatToman(payment.amountToman)}</span>
                    <a href={payment.receiptImageUrl!} target="_blank" rel="noreferrer" className="text-indigo-700 underline">مشاهده رسید سفارش</a>
                  </div>
                ))}
                {state.result ? <p role="status" className="font-semibold text-slate-700">{state.result}</p> : canVerify && (
                  <div className="flex gap-2">
                    <button type="button" disabled={state.busy} onClick={() => verifyOrder(row.id, "approve")}
                      className="rounded-lg bg-emerald-600 px-3 py-2 text-white disabled:opacity-50">
                      {state.busy ? "در حال ثبت…" : "تأیید رسید سفارش"}
                    </button>
                    <button type="button" disabled={state.busy} onClick={() => verifyOrder(row.id, "reject")}
                      className="rounded-lg border border-rose-200 px-3 py-2 text-rose-700 disabled:opacity-50">رد</button>
                  </div>
                )}
                {state.error && <p role="alert" className="text-rose-700">{state.error}</p>}
              </div>
            )}
          </section>
        );
      })}
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </div>
  );
}

