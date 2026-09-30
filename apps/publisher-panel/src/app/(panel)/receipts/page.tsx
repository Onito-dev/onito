"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  XCircle,
  ReceiptText,
  ExternalLink,
  Archive,
  Inbox,
  X,
} from "lucide-react";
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

interface PaymentRef {
  id: string;
  amountToman: number;
  method: string;
  status: string;
  receiptImageUrl?: string | null;
  trackingCode?: string | null;
  senderCardLast4?: string | null;
  createdAt: string;
}

interface PendingReceiptRow {
  id: string;
  orderNumber: string;
  finalPayableToman: number;
  paymentStatus: string;
  orderStatus: string;
  createdAt: string;
  recipientName?: string | null;
  recipientPhone?: string | null;
  customer?: {
    user?: { displayName?: string | null; phone?: string | null };
  } | null;
  payments: PaymentRef[];
}

/** Row of the reviewed-receipts archive (GET /v1/orders/receipts/reviewed). */
interface ArchivedReceiptRow {
  id: string;
  orderId: string;
  amountToman: number;
  method: string;
  status: string;
  receiptImageUrl?: string | null;
  trackingCode?: string | null;
  senderCardLast4?: string | null;
  reviewedAt: string;
  reviewerName?: string | null;
  createdAt: string;
  order: {
    id: string;
    orderNumber: string;
    finalPayableToman: number;
    paymentStatus: string;
    orderStatus: string;
    createdAt: string;
    customer?: {
      user?: { displayName?: string | null; phone?: string | null };
    } | null;
  };
}

type Tab = "pending" | "archive";

const PAGE_SIZE = 10;

export default function ReceiptsPage() {
  const { api } = useAuth();

  const [tab, setTab] = useState<Tab>("pending");
  const [page, setPage] = useState(1);

  /**
   * URL of the receipt being previewed. Receipts used to be reachable only
   * through a bare `target="_blank"` link, which shows nothing at all when the
   * stored value is a base64 data URL (browsers refuse top-level data: URL
   * navigation). Rendering the image in place is what lets a publisher actually
   * read the receipt before approving it.
   */
  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);

  const [rows, setRows] = useState<PendingReceiptRow[]>([]);
  const [archived, setArchived] = useState<ArchivedReceiptRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // per-order action state: orderId → { acting, rejecting, reason, message }
  const [actionState, setActionState] = useState<
    Record<
      string,
      {
        acting: boolean;
        rejecting: boolean;
        reason: string;
        message?: string;
      }
    >
  >({});

  const fetchPage = useCallback(
    (targetTab: Tab, targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      const req =
        targetTab === "pending"
          ? api.orders.pendingReceipts({ page: targetPage, pageSize: PAGE_SIZE })
          : api.orders.reviewedReceipts({ page: targetPage, pageSize: PAGE_SIZE });
      req
        .then((res) => {
          const paginated = res as unknown as Paginated<
            PendingReceiptRow | ArchivedReceiptRow
          >;
          if (cancelled) return;
          if (targetTab === "pending") {
            setRows(paginated.data as PendingReceiptRow[]);
          } else {
            setArchived(paginated.data as ArchivedReceiptRow[]);
          }
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت رسیدها");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    },
    [api]
  );

  useEffect(() => {
    fetchPage(tab, page);
  }, [fetchPage, tab, page]);

  function switchTab(next: Tab) {
    if (next === tab) return;
    setTab(next);
    setPage(1);
  }

  function patchState(
    orderId: string,
    patch: Partial<{
      acting: boolean;
      rejecting: boolean;
      reason: string;
      message?: string;
    }>
  ) {
    setActionState((prev) => {
      const base = prev[orderId] ?? { acting: false, rejecting: false, reason: "" };
      return { ...prev, [orderId]: { ...base, ...patch } };
    });
  }

  async function verify(orderId: string, action: "approve" | "reject") {
    const st = actionState[orderId] ?? { acting: false, rejecting: false, reason: "" };
    patchState(orderId, { acting: true, message: undefined });
    try {
      await api.orders.verifyReceipt(orderId, {
        action,
        ...(action === "reject" && st.reason ? { reason: st.reason } : {}),
      });
      patchState(orderId, {
        acting: false,
        rejecting: false,
        reason: "",
        message: action === "approve" ? "رسید تأیید شد ✅" : "رسید رد شد",
      });
      // Refresh the queue after a short pause so the user sees the result.
      setTimeout(() => fetchPage("pending", page), 800);
    } catch (err) {
      patchState(orderId, {
        acting: false,
        message: undefined,
      });
      setError(err instanceof Error ? err.message : "خطا در ثبت بررسی");
    }
  }

  const tabButton = (key: Tab, label: string, icon: React.ReactNode) => (
    <button
      key={key}
      type="button"
      onClick={() => switchTab(key)}
      className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
        tab === key
          ? "bg-sky-600 text-white shadow-sm"
          : "text-slate-600 hover:bg-slate-100"
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">بررسی رسیدها</h1>
        <p className="mt-1 text-xs text-slate-500">
          رسیدهای کارت‌به‌کارت سفارش‌های شما — در انتظار بررسی و آرشیو تصمیم‌های گذشته
        </p>
      </header>

      {/* Tabs */}
      <div className="mb-5 inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {tabButton("pending", "در انتظار بررسی", <Inbox className="h-4 w-4" />)}
        {tabButton("archive", "آرشیو رسیدها", <Archive className="h-4 w-4" />)}
      </div>

      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : tab === "pending" ? (
        rows.length === 0 ? (
          <EmptyState
            title="رسیدی در انتظار بررسی نیست"
            description="هر زمان مشتری رسید پرداخت را ثبت کند، اینجا نمایش داده می‌شود."
          />
        ) : (
          <>
            <div className="space-y-3">
              {rows.map((row) => {
                const st =
                  actionState[row.id] ?? {
                    acting: false,
                    rejecting: false,
                    reason: "",
                  };
                const customerName =
                  row.customer?.user?.displayName ?? row.recipientName ?? "—";
                return (
                  <div
                    key={row.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    {/* Header row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/orders/${row.id}`}
                          className="inline-flex items-center gap-1 text-sm font-bold text-slate-900 hover:text-sky-700"
                        >
                          <span dir="ltr">{row.orderNumber}</span>
                          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                        </Link>
                        <Badge tone={statusMeta(PAYMENT_STATUS, row.paymentStatus).tone}>
                          {statusMeta(PAYMENT_STATUS, row.paymentStatus).label}
                        </Badge>
                        <span className="text-xs text-slate-400">
                          {formatDateFa(row.createdAt)}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 tabular-nums">
                        {formatToman(row.finalPayableToman)}
                      </div>
                    </div>

                    {/* Payment details */}
                    <div className="mt-3 space-y-2">
                      {row.payments.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2.5"
                        >
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                            <span className="font-medium text-slate-800">
                              {PAYMENT_METHOD[p.method] ?? p.method} ·{" "}
                              {formatToman(p.amountToman)}
                            </span>
                            <span className="text-slate-400">
                              {formatDateFa(p.createdAt)}
                            </span>
                            {p.trackingCode ? (
                              <span dir="ltr" className="text-slate-500">
                                کد پیگیری: {p.trackingCode}
                              </span>
                            ) : null}
                            {p.senderCardLast4 ? (
                              <span dir="ltr" className="text-slate-500">
                                کارت: **** {p.senderCardLast4}
                              </span>
                            ) : null}
                          </div>
                          {p.receiptImageUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewReceipt(p.receiptImageUrl ?? null)}
                              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-1 pl-0 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                            >
                              <img
                                src={p.receiptImageUrl}
                                alt="رسید واریزی"
                                className="h-9 w-9 rounded-l-lg border-r border-slate-100 object-cover"
                              />
                              <span className="inline-flex items-center gap-1 pr-2.5">
                                <ReceiptText className="h-3.5 w-3.5" />
                                مشاهده رسید
                              </span>
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>

                    {/* Actions */}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={st.acting}
                        onClick={() => verify(row.id, "approve")}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        تأیید رسید
                      </button>

                      {st.rejecting ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            value={st.reason}
                            onChange={(e) =>
                              patchState(row.id, { reason: e.target.value })
                            }
                            placeholder="دلیل رد (اختیاری)"
                            className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100"
                          />
                          <button
                            type="button"
                            disabled={st.acting}
                            onClick={() => verify(row.id, "reject")}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                          >
                            <XCircle className="h-4 w-4" />
                            تأیید رد
                          </button>
                          <button
                            type="button"
                            onClick={() => patchState(row.id, { rejecting: false, reason: "" })}
                            className="rounded-lg px-2 py-2 text-xs text-slate-500 hover:text-slate-700"
                          >
                            انصراف
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => patchState(row.id, { rejecting: true })}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
                        >
                          <XCircle className="h-4 w-4" />
                          رد رسید
                        </button>
                      )}

                      {st.message ? (
                        <span className="text-xs font-medium text-emerald-600">
                          {st.message}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                مجموع: {formatNumberFa(total)} رسید در انتظار
              </span>
              <Pagination page={page} totalPages={totalPages} onChange={setPage} />
            </div>
          </>
        )
      ) : archived.length === 0 ? (
        <EmptyState
          title="آرشیو خالی است"
          description="رسیدهایی که تأیید یا رد شوند به‌صورت خودکار اینجا بایگانی می‌شوند."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">سفارش</th>
                  <th className="px-4 py-3 text-start">مشتری</th>
                  <th className="px-4 py-3 text-start">مبلغ</th>
                  <th className="px-4 py-3 text-start">نتیجه</th>
                  <th className="px-4 py-3 text-start">بررسی‌کننده</th>
                  <th className="px-4 py-3 text-start">تاریخ بررسی</th>
                  <th className="px-4 py-3 text-start">رسید</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {archived.map((r) => {
                  const customerName =
                    r.order.customer?.user?.displayName ?? "—";
                  const tone =
                    r.status === "succeeded"
                      ? "green"
                      : r.status === "refunded"
                        ? "amber"
                        : "red";
                  const label =
                    r.status === "succeeded"
                      ? "تأیید شد"
                      : r.status === "refunded"
                        ? "استرداد شد"
                        : "رد شد";
                  return (
                    <tr key={r.id} className="transition-colors hover:bg-slate-50">
                      <td className="whitespace-nowrap px-4 py-3">
                        <Link
                          href={`/orders/${r.orderId}`}
                          className="inline-flex items-center gap-1 font-medium text-slate-900 hover:text-sky-700"
                        >
                          <span dir="ltr">{r.order.orderNumber}</span>
                          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                        </Link>
                      </td>
                      <td className="max-w-40 px-4 py-3">
                        <div className="truncate text-slate-700">{customerName}</div>
                        {r.order.customer?.user?.phone ? (
                          <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">
                            {r.order.customer.user.phone}
                          </div>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums font-medium text-slate-900">
                        {formatToman(r.amountToman)}
                        <div className="text-[11px] font-normal text-slate-400">
                          {PAYMENT_METHOD[r.method] ?? r.method}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={tone}>{label}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {r.reviewerName ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                        {formatDateFa(r.reviewedAt)}
                      </td>
                      <td className="px-4 py-3">
                        {r.receiptImageUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewReceipt(r.receiptImageUrl ?? null)}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-1 pl-0 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                          >
                            <img
                              src={r.receiptImageUrl}
                              alt="رسید واریزی"
                              className="h-8 w-8 rounded-l-lg border-r border-slate-100 object-cover"
                            />
                            <span className="inline-flex items-center gap-1 pr-2.5">
                              <ReceiptText className="h-3.5 w-3.5" />
                              مشاهده
                            </span>
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} رسید بایگانی‌شده
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      {/* Receipt preview — the publisher reads the receipt here, then decides. */}
      {previewReceipt ? (
        <div
          onClick={() => setPreviewReceipt(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-white p-4 shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
                <ReceiptText className="h-4 w-4 text-sky-600" />
                تصویر رسید واریز
              </span>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                aria-label="بستن"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[75vh] overflow-auto rounded-xl border border-slate-200 bg-slate-50">
              <img src={previewReceipt} alt="رسید واریز" className="h-auto w-full" />
            </div>

            <div className="mt-3 text-left">
              <a
                href={previewReceipt}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-sky-700 hover:underline"
              >
                باز کردن تصویر در تب جدید
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
