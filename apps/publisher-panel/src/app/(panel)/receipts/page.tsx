"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  XCircle,
  ReceiptText,
  ExternalLink,
  Archive,
  Inbox,
  X,
  Search,
  CreditCard,
  Package,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Eye,
  Check,
  AlertCircle,
  Calendar,
  User,
  RefreshCw,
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
  installments?: {
    id: string;
    installmentNumber: number;
    orderItem?: { titleFa: string } | null;
  }[];
}

interface PendingInstallmentRef {
  id: string;
  installmentNumber: number;
  amountToman: number;
  status: string;
  dueAt?: string | null;
  dueLabelFa?: string | null;
  orderItem?: {
    id: string;
    titleFa: string;
    product?: { id: string; titleFa: string } | null;
  } | null;
  payment?: PaymentRef | null;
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
  installments?: PendingInstallmentRef[];
}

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
  installments?: {
    id: string;
    installmentNumber: number;
    dueLabelFa?: string | null;
    orderItem?: { titleFa: string } | null;
  }[];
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

interface PreviewModalData {
  imageUrl: string;
  title: string;
  orderNumber?: string;
  orderId?: string;
  customerName?: string;
  customerPhone?: string;
  amountToman?: number;
  trackingCode?: string | null;
  senderCardLast4?: string | null;
  createdAt?: string;
  kind: "order" | "installment";
  targetId: string;
}

type Tab = "pending" | "archive";
type SubFilter = "all" | "orders" | "installments";
type ArchiveFilter = "all" | "succeeded" | "rejected" | "refunded";

const PAGE_SIZE = 10;

const PRESET_REASONS = [
  "مبلغ فیش با مبلغ سفارش/قسط همخوانی ندارد",
  "تصویر فیش ناخوانا، تار یا ناقص است",
  "واریز در صورتحساب بانکی یافت نشد",
  "فیش ارسالی تکراری است",
  "شماره پیگیری یا ۴ رقم آخر کارت نامعتبر است",
  "فیش متعلق به ناشر یا حساب دیگری است",
];

export default function ReceiptsPage() {
  const { api } = useAuth();

  const [tab, setTab] = useState<Tab>("pending");
  const [subFilter, setSubFilter] = useState<SubFilter>("all");
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const [previewData, setPreviewData] = useState<PreviewModalData | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [rotation, setRotation] = useState(0);

  const [rows, setRows] = useState<PendingReceiptRow[]>([]);
  const [archived, setArchived] = useState<ArchivedReceiptRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(new Set<string>());

  // actionState: targetKey (order-ID or inst-ID) → { acting, rejecting, reason, message }
  const [actionState, setActionState] = useState<
    Record<
      string,
      {
        acting: boolean;
        rejecting: boolean;
        reason: string;
        message?: string;
        error?: string;
      }
    >
  >({});

  const fetchPage = useCallback(
    (targetTab: Tab, targetPage: number, queryParam?: string) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      const params: Record<string, unknown> = {
        page: targetPage,
        pageSize: PAGE_SIZE,
      };
      if (queryParam?.trim()) {
        params.search = queryParam.trim();
      }

      const req =
        targetTab === "pending"
          ? api.orders.pendingReceipts(params)
          : api.orders.reviewedReceipts(params);

      req
        .then((res) => {
          const paginated = res as unknown as Paginated<
            PendingReceiptRow | ArchivedReceiptRow
          >;
          if (cancelled) return;
          setActionState({});
          if (targetTab === "pending") {
            setRows((paginated.data as PendingReceiptRow[]) ?? []);
          } else {
            setArchived((paginated.data as ArchivedReceiptRow[]) ?? []);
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
      return () => { cancelled = true; };
    },
    [api]
  );

  useEffect(() => {
    return fetchPage(tab, page, searchQuery);
  }, [fetchPage, tab, page, searchQuery]);

  function switchTab(next: Tab) {
    if (next === tab) return;
    setTab(next);
    setPage(1);
    setSearchQuery("");
  }

  function patchState(
    key: string,
    patch: Partial<{
      acting: boolean;
      rejecting: boolean;
      reason: string;
      message?: string;
      error?: string;
    }>
  ) {
    setActionState((prev) => {
      const base = prev[key] ?? { acting: false, rejecting: false, reason: "" };
      return { ...prev, [key]: { ...base, ...patch } };
    });
  }

  async function verifyOrder(orderId: string, action: "approve" | "reject", customReason?: string) {
    const key = `order-${orderId}`;
    if (inFlight.current.has(key) || actionState[key]?.message) return;
    inFlight.current.add(key);
    const st = actionState[key] ?? { acting: false, rejecting: false, reason: "" };
    const reasonToSend = customReason ?? st.reason;

    patchState(key, { acting: true, message: undefined, error: undefined });
    try {
      await api.orders.verifyReceipt(orderId, {
        action,
        ...(action === "reject" && reasonToSend ? { reason: reasonToSend } : {}),
      });
      patchState(key, {
        acting: false,
        rejecting: false,
        reason: "",
        message: action === "approve" ? "رسید سفارش تأیید شد ✅" : "رسید سفارش رد شد",
      });
      if (previewData?.targetId === orderId) {
        setPreviewData(null);
      }
    } catch (err) {
      patchState(key, { acting: false, message: undefined });
      patchState(key, { error: err instanceof Error ? err.message : "خطا در ثبت بررسی سفارش" });
    } finally {
      inFlight.current.delete(key);
    }
  }

  async function verifyInstallment(installmentId: string, action: "approve" | "reject", customReason?: string) {
    const key = `inst-${installmentId}`;
    if (inFlight.current.has(key) || actionState[key]?.message) return;
    inFlight.current.add(key);
    const st = actionState[key] ?? { acting: false, rejecting: false, reason: "" };
    const reasonToSend = customReason ?? st.reason;

    patchState(key, { acting: true, message: undefined, error: undefined });
    try {
      await api.installments.verify(installmentId, {
        action,
        ...(action === "reject" && reasonToSend ? { reason: reasonToSend } : {}),
      });
      patchState(key, {
        acting: false,
        rejecting: false,
        reason: "",
        message: action === "approve" ? "رسید قسط تأیید شد ✅" : "رسید قسط رد شد",
      });
      if (previewData?.targetId === installmentId) {
        setPreviewData(null);
      }
    } catch (err) {
      patchState(key, { acting: false, message: undefined });
      patchState(key, { error: err instanceof Error ? err.message : "خطا در بررسی رسید قسط" });
    } finally {
      inFlight.current.delete(key);
    }
  }

  // Count totals for pending sub-filters
  const { directOrderReceiptsCount, installmentReceiptsCount } = useMemo(() => {
    let ordersCount = 0;
    let instCount = 0;
    for (const r of rows) {
      const hasDirectPayments = r.payments?.some(
        (p) => (!p.installments || p.installments.length === 0) && Boolean(p.receiptImageUrl)
      );
      if (hasDirectPayments) ordersCount++;
      if (r.installments && r.installments.length > 0) {
        instCount += r.installments.length;
      }
    }
    return { directOrderReceiptsCount: ordersCount, installmentReceiptsCount: instCount };
  }, [rows]);

  // Filtered rows for pending tab
  const filteredPendingRows = useMemo(() => {
    return rows.filter((r) => {
      const directPayments = r.payments?.filter(
        (p) => (!p.installments || p.installments.length === 0) && Boolean(p.receiptImageUrl)
      ) ?? [];
      const instStages = r.installments ?? [];

      if (subFilter === "orders" && directPayments.length === 0) {
        return false;
      }
      if (subFilter === "installments" && instStages.length === 0) {
        return false;
      }
      return true;
    });
  }, [rows, subFilter]);

  // Filtered archived rows
  const filteredArchivedRows = useMemo(() => {
    if (archiveFilter === "all") return archived;
    return archived.filter((r) => r.status === archiveFilter);
  }, [archived, archiveFilter]);

  function openPreview(data: PreviewModalData) {
    setPreviewData(data);
    setZoomLevel(1);
    setRotation(0);
  }

  return (
    <div className="mx-auto max-w-6xl pb-16">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">بررسی و تایید رسیدها</h1>
          <p className="mt-1 text-xs text-slate-500">
            بررسی فیش‌های بانکی کارت‌به‌کارت سفارش‌ها و اقساط پروژه‌ها و آرشیو تصمیم‌ها
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchPage(tab, page, searchQuery)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>بروزرسانی</span>
        </button>
      </header>

      {/* Main Tabs */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => switchTab("pending")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              tab === "pending"
                ? "bg-sky-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Inbox className="h-4 w-4" />
            <span>در انتظار بررسی</span>
            {total > 0 && tab === "pending" ? (
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold text-white">
                {formatNumberFa(total)}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => switchTab("archive")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              tab === "archive"
                ? "bg-sky-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Archive className="h-4 w-4" />
            <span>آرشیو رسیدها</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative min-w-64 max-w-sm flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="جستجو با شماره سفارش یا خریدار..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pe-3 ps-9 text-xs outline-none placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setPage(1);
              }}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Sub-filters for Pending tab */}
      {tab === "pending" ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-slate-200/80 pb-3 text-xs">
          <span className="font-semibold text-slate-500">فیلتر فیش‌ها:</span>
          <button
            type="button"
            onClick={() => setSubFilter("all")}
            className={`rounded-lg px-3 py-1.5 font-bold transition-all ${
              subFilter === "all"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            همه رسیدها ({formatNumberFa(rows.length)})
          </button>
          <button
            type="button"
            onClick={() => setSubFilter("orders")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition-all ${
              subFilter === "orders"
                ? "bg-sky-600 text-white shadow-sm"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            <ReceiptText className="h-3.5 w-3.5" />
            <span>رسید سفارشات ({formatNumberFa(directOrderReceiptsCount)})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubFilter("installments")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition-all ${
              subFilter === "installments"
                ? "bg-violet-600 text-white shadow-sm"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            <span>رسید اقساط ({formatNumberFa(installmentReceiptsCount)})</span>
          </button>
        </div>
      ) : (
        /* Sub-filters for Archive tab */
        <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-slate-200/80 pb-3 text-xs">
          <span className="font-semibold text-slate-500">وضعیت بررسی:</span>
          {(
            [
              { key: "all", label: "همه تصمیم‌ها" },
              { key: "succeeded", label: "تأییدشده" },
              { key: "rejected", label: "ردشده" },
              { key: "refunded", label: "استردادشده" },
            ] as const
          ).map((filter) => (
            <button
              key={filter.key}
              type="button"
              onClick={() => setArchiveFilter(filter.key)}
              className={`rounded-lg px-3 py-1.5 font-bold transition-all ${
                archiveFilter === filter.key
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      )}

      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : tab === "pending" ? (
        filteredPendingRows.length === 0 ? (
          <EmptyState
            title="رسیدی در انتظار بررسی نیست"
            description={
              searchQuery
                ? "موردی با این عبارت جستجو یافت نشد."
                : "هر زمان مشتری رسید پرداخت سفارش یا قسطی را آپلود کند، فوراً اینجا نمایش داده می‌شود."
            }
          />
        ) : (
          <div className="space-y-4">
            {filteredPendingRows.map((row) => {
              const customerName =
                row.customer?.user?.displayName ?? row.recipientName ?? "خریدار";
              const customerPhone =
                row.customer?.user?.phone ?? row.recipientPhone ?? "—";

              const directPayments = (row.payments ?? []).filter(
                (p) => (!p.installments || p.installments.length === 0) && Boolean(p.receiptImageUrl)
              );
              const pendingInstallments = row.installments ?? [];

              const showDirectSection = subFilter !== "installments" && directPayments.length > 0;
              const showInstSection = subFilter !== "orders" && pendingInstallments.length > 0;

              return (
                <div
                  key={row.id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition-all hover:border-slate-300"
                >
                  {/* Order Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <Link
                        href={`/orders/${row.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-900 transition-colors hover:bg-sky-50 hover:text-sky-700"
                        title="مشاهده جزئیات سفارش در صفحه اختصاصی"
                      >
                        <span dir="ltr">{row.orderNumber}</span>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                      </Link>

                      <Badge tone={statusMeta(PAYMENT_STATUS, row.paymentStatus).tone}>
                        {statusMeta(PAYMENT_STATUS, row.paymentStatus).label}
                      </Badge>

                      <span className="flex items-center gap-1 text-xs text-slate-500">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        <span>{customerName}</span>
                        <span dir="ltr" className="text-slate-400">
                          ({customerPhone})
                        </span>
                      </span>

                      <span className="flex items-center gap-1 text-xs text-slate-400">
                        <Calendar className="h-3 w-3" />
                        {formatDateFa(row.createdAt)}
                      </span>
                    </div>

                    <div className="text-left">
                      <span className="text-[10px] text-slate-400 block">مبلغ کل سفارش:</span>
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatToman(row.finalPayableToman)}
                      </span>
                    </div>
                  </div>

                  {/* 1. INSTALLMENT RECEIPTS SECTION */}
                  {showInstSection && (
                    <div className="mt-3 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-violet-700">
                        <CreditCard className="h-4 w-4" />
                        <span>فیش‌های اقساط پروژه ({formatNumberFa(pendingInstallments.length)})</span>
                      </div>

                      {pendingInstallments.map((inst) => {
                        const key = `inst-${inst.id}`;
                        const st = actionState[key] ?? {
                          acting: false,
                          rejecting: false,
                          reason: "",
                        };
                        const receiptUrl = inst.payment?.receiptImageUrl;
                        const productTitle =
                          inst.orderItem?.product?.titleFa ||
                          inst.orderItem?.titleFa ||
                          "محصول اقساطی";
                        const stageLabel =
                          inst.dueLabelFa || `قسط ${formatNumberFa(inst.installmentNumber)}`;

                        return (
                          <div
                            key={inst.id}
                            className="flex flex-col gap-3 rounded-xl border border-violet-100 bg-violet-50/40 p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex items-start gap-3">
                              {receiptUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPreview({
                                      imageUrl: receiptUrl,
                                      title: `رسید ${stageLabel} — ${productTitle}`,
                                      orderNumber: row.orderNumber,
                                      orderId: row.id,
                                      customerName,
                                      customerPhone,
                                      amountToman: inst.amountToman,
                                      trackingCode: inst.payment?.trackingCode,
                                      senderCardLast4: inst.payment?.senderCardLast4,
                                      createdAt: inst.payment?.createdAt,
                                      kind: "installment",
                                      targetId: inst.id,
                                    })
                                  }
                                  className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-violet-200 bg-white"
                                  title="مشاهده تصویر بزرگ رسید"
                                >
                                  <img
                                    src={receiptUrl}
                                    alt="رسید قسط"
                                    className="h-full w-full object-cover transition-transform group-hover:scale-110"
                                  />
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 text-white">
                                    <Eye className="h-4 w-4" />
                                  </div>
                                </button>
                              ) : (
                                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-violet-200 bg-violet-100/50 text-violet-400">
                                  <CreditCard className="h-6 w-6" />
                                </div>
                              )}

                              <div className="space-y-1 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-md bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                    {stageLabel}
                                  </span>
                                  <span className="font-bold text-slate-800">{productTitle}</span>
                                  <span className="font-bold text-violet-700 tabular-nums">
                                    {formatToman(inst.amountToman)}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                                  {inst.dueAt ? (
                                    <span>موعد سررسید: {formatDateFa(inst.dueAt)}</span>
                                  ) : null}
                                  {inst.payment?.trackingCode ? (
                                    <span dir="ltr">کد پیگیری: {inst.payment.trackingCode}</span>
                                  ) : null}
                                  {inst.payment?.senderCardLast4 ? (
                                    <span dir="ltr">کارت مبدا: **** {inst.payment.senderCardLast4}</span>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            {/* Actions for installment */}
                            <div className="flex flex-wrap items-center gap-2">
                              {st.message ? (
                                <span className="text-xs font-bold text-emerald-600">{st.message}</span>
                              ) : null}

                              {st.error && <p role="alert" className="text-xs text-rose-700">{st.error}</p>}
                              {st.message ? null : st.rejecting ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <select
                                    value={st.reason}
                                    onChange={(e) => patchState(key, { reason: e.target.value })}
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-red-400"
                                  >
                                    <option value="">انتخاب دلیل رد...</option>
                                    {PRESET_REASONS.map((r) => (
                                      <option key={r} value={r}>
                                        {r}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    value={st.reason}
                                    onChange={(e) => patchState(key, { reason: e.target.value })}
                                    placeholder="یا متن دلخواه..."
                                    className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-red-400"
                                  />
                                  <button
                                    type="button"
                                    disabled={st.acting}
                                    onClick={() => verifyInstallment(inst.id, "reject")}
                                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                                  >
                                    تأیید رد
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => patchState(key, { rejecting: false, reason: "" })}
                                    className="px-2 text-xs text-slate-500 hover:text-slate-700"
                                  >
                                    انصراف
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={st.acting}
                                    onClick={() => verifyInstallment(inst.id, "approve")}
                                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="h-4 w-4" />
                                    <span>تأیید رسید قسط</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={st.acting}
                                    onClick={() => patchState(key, { rejecting: true })}
                                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50"
                                  >
                                    <XCircle className="h-4 w-4" />
                                    <span>رد</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* 2. DIRECT ORDER PAYMENTS SECTION */}
                  {showDirectSection && (
                    <div className="mt-3 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-sky-700">
                        <ReceiptText className="h-4 w-4" />
                        <span>رسیدهای پرداخت سفارش ({formatNumberFa(directPayments.length)})</span>
                      </div>

                      {directPayments.map((p) => {
                        const key = `order-${row.id}`;
                        const st = actionState[key] ?? {
                          acting: false,
                          rejecting: false,
                          reason: "",
                        };

                        return (
                          <div
                            key={p.id}
                            className="flex flex-col gap-3 rounded-xl border border-sky-100 bg-sky-50/40 p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex items-start gap-3">
                              {p.receiptImageUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPreview({
                                      imageUrl: p.receiptImageUrl!,
                                      title: `رسید سفارش #${row.orderNumber}`,
                                      orderNumber: row.orderNumber,
                                      orderId: row.id,
                                      customerName,
                                      customerPhone,
                                      amountToman: p.amountToman,
                                      trackingCode: p.trackingCode,
                                      senderCardLast4: p.senderCardLast4,
                                      createdAt: p.createdAt,
                                      kind: "order",
                                      targetId: row.id,
                                    })
                                  }
                                  className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-sky-200 bg-white"
                                  title="مشاهده تصویر بزرگ فیش"
                                >
                                  <img
                                    src={p.receiptImageUrl}
                                    alt="رسید سفارش"
                                    className="h-full w-full object-cover transition-transform group-hover:scale-110"
                                  />
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 text-white">
                                    <Eye className="h-4 w-4" />
                                  </div>
                                </button>
                              ) : (
                                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-100/50 text-sky-400">
                                  <ReceiptText className="h-6 w-6" />
                                </div>
                              )}

                              <div className="space-y-1 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-slate-800">
                                    {PAYMENT_METHOD[p.method] ?? p.method}
                                  </span>
                                  <span className="font-bold text-sky-700 tabular-nums">
                                    {formatToman(p.amountToman)}
                                  </span>
                                  <span className="text-slate-400">
                                    {formatDateFa(p.createdAt)}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                                  {p.trackingCode ? (
                                    <span dir="ltr">کد ارجاع: {p.trackingCode}</span>
                                  ) : null}
                                  {p.senderCardLast4 ? (
                                    <span dir="ltr">کارت مبدا: **** {p.senderCardLast4}</span>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            {/* Actions for order */}
                            <div className="flex flex-wrap items-center gap-2">
                              {st.message ? (
                                <span className="text-xs font-bold text-emerald-600">{st.message}</span>
                              ) : null}

                              {st.error && <p role="alert" className="text-xs text-rose-700">{st.error}</p>}
                              {st.message ? null : st.rejecting ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <select
                                    value={st.reason}
                                    onChange={(e) => patchState(key, { reason: e.target.value })}
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-red-400"
                                  >
                                    <option value="">انتخاب دلیل رد...</option>
                                    {PRESET_REASONS.map((r) => (
                                      <option key={r} value={r}>
                                        {r}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    value={st.reason}
                                    onChange={(e) => patchState(key, { reason: e.target.value })}
                                    placeholder="یا متن دلخواه..."
                                    className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-red-400"
                                  />
                                  <button
                                    type="button"
                                    disabled={st.acting}
                                    onClick={() => verifyOrder(row.id, "reject")}
                                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                                  >
                                    تأیید رد
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => patchState(key, { rejecting: false, reason: "" })}
                                    className="px-2 text-xs text-slate-500 hover:text-slate-700"
                                  >
                                    انصراف
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={st.acting}
                                    onClick={() => verifyOrder(row.id, "approve")}
                                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="h-4 w-4" />
                                    <span>تأیید رسید سفارش</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={st.acting}
                                    onClick={() => patchState(key, { rejecting: true })}
                                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50"
                                  >
                                    <XCircle className="h-4 w-4" />
                                    <span>رد</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="mt-4 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                مجموع: {formatNumberFa(total)} سفارش در صف بررسی
              </span>
              <Pagination page={page} totalPages={totalPages} onChange={setPage} />
            </div>
          </div>
        )
      ) : filteredArchivedRows.length === 0 ? (
        <EmptyState
          title="آرشیو خالی است"
          description={
            searchQuery
              ? "موردی با این عبارت در آرشیو یافت نشد."
              : "رسیدهایی که تأیید یا رد شوند به‌صورت خودکار اینجا بایگانی می‌شوند."
          }
        />
      ) : (
        /* ARCHIVE TABLE */
        <>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-start text-xs font-bold text-slate-600">
                  <th className="px-4 py-3.5 text-start">سفارش</th>
                  <th className="px-4 py-3.5 text-start">مشتری</th>
                  <th className="px-4 py-3.5 text-start">نوع پرداخت</th>
                  <th className="px-4 py-3.5 text-start">مبلغ</th>
                  <th className="px-4 py-3.5 text-start">نتیجه</th>
                  <th className="px-4 py-3.5 text-start">بررسی‌کننده</th>
                  <th className="px-4 py-3.5 text-start">تاریخ بررسی</th>
                  <th className="px-4 py-3.5 text-start">فیش</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredArchivedRows.map((r) => {
                  const customerName = r.order.customer?.user?.displayName ?? "—";
                  const phone = r.order.customer?.user?.phone;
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

                  const isInstallment = r.installments && r.installments.length > 0;
                  const instInfo = isInstallment ? r.installments![0] : null;

                  return (
                    <tr key={r.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3">
                        <Link
                          href={`/orders/${r.orderId}`}
                          className="inline-flex items-center gap-1 font-bold text-slate-900 hover:text-sky-700"
                        >
                          <span dir="ltr">{r.order.orderNumber}</span>
                          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                        </Link>
                      </td>
                      <td className="max-w-44 px-4 py-3">
                        <div className="truncate font-medium text-slate-800">{customerName}</div>
                        {phone ? (
                          <div dir="ltr" className="truncate text-[11px] text-slate-400">
                            {phone}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        {isInstallment ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 border border-violet-100">
                            <CreditCard className="h-3 w-3" />
                            <span>
                              {instInfo?.dueLabelFa || `قسط ${instInfo?.installmentNumber}`}
                              {instInfo?.orderItem?.titleFa ? ` · ${instInfo.orderItem.titleFa}` : ""}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700 border border-sky-100">
                            <ReceiptText className="h-3 w-3" />
                            <span>پرداخت مستقیم</span>
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900 tabular-nums">
                        {formatToman(r.amountToman)}
                        <div className="text-[11px] font-normal text-slate-400">
                          {PAYMENT_METHOD[r.method] ?? r.method}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={tone}>{label}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {r.reviewerName ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatDateFa(r.reviewedAt)}
                      </td>
                      <td className="px-4 py-3">
                        {r.receiptImageUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              openPreview({
                                imageUrl: r.receiptImageUrl!,
                                title: `رسید آرشیو شده — #${r.order.orderNumber}`,
                                orderNumber: r.order.orderNumber,
                                customerName,
                                customerPhone: phone || undefined,
                                amountToman: r.amountToman,
                                trackingCode: r.trackingCode,
                                senderCardLast4: r.senderCardLast4,
                                createdAt: r.createdAt,
                                kind: "order",
                                targetId: r.id,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1 pe-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                          >
                            <img
                              src={r.receiptImageUrl}
                              alt="رسید"
                              className="h-7 w-7 rounded object-cover"
                            />
                            <span>مشاهده</span>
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
              مجموع: {formatNumberFa(total)} رسید در آرشیو
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      {/* Advanced Lightbox Modal with Zoom, Rotation & Fast Decisions */}
      {previewData ? (
        <div
          onClick={() => setPreviewData(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5 bg-slate-900/90">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-5 w-5 text-sky-400" />
                <h3 className="text-sm font-bold text-white">{previewData.title}</h3>
              </div>

              {/* Viewer Controls */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="بزرگ‌نمایی"
                  onClick={() => setZoomLevel((z) => Math.min(2.5, z + 0.25))}
                  className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="کوچک‌نمایی"
                  onClick={() => setZoomLevel((z) => Math.max(0.5, z - 0.25))}
                  className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="چرخش ۹۰ درجه"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomLevel(1);
                    setRotation(0);
                  }}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-400 hover:text-white"
                >
                  بازنشانی
                </button>
                <div className="mx-1 h-4 w-px bg-slate-800" />
                <button
                  type="button"
                  onClick={() => setPreviewData(null)}
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Modal Body: The Image */}
            <div className="relative flex-1 overflow-auto bg-slate-950 p-4 flex items-center justify-center min-h-[50vh]">
              <div
                style={{
                  transform: `scale(${zoomLevel}) rotate(${rotation}deg)`,
                  transition: "transform 0.2s ease-out",
                }}
                className="max-h-[60vh] max-w-full origin-center flex items-center justify-center"
              >
                <img
                  src={previewData.imageUrl}
                  alt={previewData.title}
                  className="max-h-[60vh] w-auto rounded-xl object-contain shadow-md"
                />
              </div>
            </div>

            {/* Modal Footer: Metadata & Quick Decision Buttons */}
            <div className="border-t border-slate-800 bg-slate-900/95 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-300">
                  {previewData.amountToman ? (
                    <div>
                      <span className="text-slate-400">مبلغ واریزی: </span>
                      <strong className="text-emerald-400 font-bold font-mono">
                        {formatToman(previewData.amountToman)}
                      </strong>
                    </div>
                  ) : null}
                  {previewData.customerName ? (
                    <div>
                      <span className="text-slate-400">خریدار: </span>
                      <strong className="text-white">{previewData.customerName}</strong>
                    </div>
                  ) : null}
                  {previewData.trackingCode ? (
                    <div>
                      <span className="text-slate-400">کد ارجاع: </span>
                      <strong className="text-sky-300 font-mono">{previewData.trackingCode}</strong>
                    </div>
                  ) : null}
                  {previewData.senderCardLast4 ? (
                    <div>
                      <span className="text-slate-400">کارت مبدا: </span>
                      <strong className="text-slate-200 font-mono">
                        **** {previewData.senderCardLast4}
                      </strong>
                    </div>
                  ) : null}
                </div>

                <a
                  href={previewData.imageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>مشاهده در اندازه واقعی (تب جدید)</span>
                </a>
              </div>

              {/* Direct Action Buttons inside Lightbox if in Pending Mode */}
              {tab === "pending" && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => {
                      if (previewData.kind === "installment") {
                        verifyInstallment(previewData.targetId, "approve");
                      } else {
                        verifyOrder(previewData.targetId, "approve");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-emerald-600/20 transition-all hover:bg-emerald-500"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>تأیید و ثبت رسید</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const reason = window.prompt("دلیل رد رسید را وارد کنید (اختیاری):") || undefined;
                      if (reason !== null) {
                        if (previewData.kind === "installment") {
                          verifyInstallment(previewData.targetId, "reject", reason);
                        } else {
                          verifyOrder(previewData.targetId, "reject", reason);
                        }
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-600/20 px-4 py-2.5 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-600/30"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>رد رسید</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
