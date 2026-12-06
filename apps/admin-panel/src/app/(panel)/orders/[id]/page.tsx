"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, XCircle, ReceiptText, Plus, Trash2, Puzzle, Pencil, Save, RefreshCcw, RotateCcw, MapPin, MessageSquare, Phone, AlertTriangle } from "lucide-react";
import type { AddOrderItemBody, OrderStatus } from "@onito/shared-types";
import CustomInstallmentFields, { parseCustomInstallmentDraft, type CustomInstallmentDraft } from "../../../../../../../packages/panel-order-forms/CustomInstallmentFields";
import { useAuth } from "@/context/AuthContext";
import { OrderShipmentsEditor } from "@/components/OrderShipmentsEditor";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
  statusMeta,
  ORDER_STATUS,
  PAYMENT_STATUS,
  PAYMENT_METHOD,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox, Modal, ghostBtn } from "@/components/ui";
import OrderEditModal, { OrderEditData } from "@/components/OrderEditModal";

interface OrderItemAddonLine {
  id: string;
  titleFa: string;
  priceToman: number;
  quantity: number;
}

interface OrderItem {
  id: string;
  titleFa: string;
  unitPriceToman: number;
  quantity: number;
  lineTotalToman: number;
  addonsTotalToman?: number;
  hasAddons?: boolean;
  addonLines?: OrderItemAddonLine[];
  product?: {
    id: string;
    titleFa: string;
    publisherId: string;
    publisher?: { nameFa: string } | null;
  } | null;
  campaign?: { titleFa: string } | null;
  /** Per-game shipping choice; null on legacy lines. */
  shippingMethod?: { nameFa: string; carrier?: string | null } | null;
}

interface OrderPayment {
  id: string;
  amountToman: number;
  method: string;
  status: string;
  receiptImageUrl?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

const ORDER_STATUS_OPTIONS = [
  "pending_payment",
  "in_review",
  "processing",
  "preparing",
  "ready_to_ship",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "refunded",
];

interface OrderEvent {
  id: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  note?: string | null;
  createdAt: string;
}

interface OrderInstallment {
  id: string;
  installmentNumber: number;
  amountToman: number;
  dueAt?: string | null;
  dueLabelFa?: string | null;
  status: string;
  paidAt?: string | null;
  orderItemId?: string | null;
  paymentId?: string | null;
  payment?: {
    id?: string;
    receiptImageUrl?: string | null;
    trackingCode?: string | null;
    senderCardLast4?: string | null;
    amountToman?: number;
    status?: string;
    createdAt?: string;
  } | null;
}

interface OrderDetail {
  shipments?: import("@onito/shared-types").Shipment[];
  id: string;
  orderNumber: string;
  torobPayTransactionId?: string | null;
  totalItemsToman: number;
  discountToman: number;
  shippingFeeToman: number;
  finalPayableToman: number;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  recipientName?: string | null;
  recipientPhone?: string | null;
  couponCode?: string | null;
  customerNotes?: string | null;
  internalNotes?: string | null;
  address?: {
    id: string;
    recipientName: string;
    phone: string;
    province: string;
    city: string;
    postalCode?: string | null;
    fullAddress: string;
  } | null;
  createdAt: string;
  customer?: {
    user?: { displayName?: string | null; fullName?: string | null; phone?: string | null } | null;
  } | null;
  items: OrderItem[];
  payments: OrderPayment[];
  events: OrderEvent[];
  installments: OrderInstallment[];
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { api } = useAuth();

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [torobCopyFeedback, setTorobCopyFeedback] = useState<{ id: string; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const [acting, setActing] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);

  // ── General order edit modal ──
  const [editModalOpen, setEditModalOpen] = useState(false);

  // ── Delete / cancel modal ──
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDeleteConfirm = async () => {
    if (!order) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.orders.remove(order.id);
      if (order.paymentMethod === "torob_pay") {
        setDeleteModalOpen(false);
        setDeleteBusy(false);
        fetchOrder();
      } else {
        router.push("/orders");
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "خطا در حذف یا لغو سفارش");
      setDeleteBusy(false);
    }
  };

  // ── Order editing (only while payment is pending) ──
  const [productOptions, setProductOptions] = useState<{ id: string; titleFa: string }[]>([]);
  const [addProductId, setAddProductId] = useState("");
  const [addInstallments, setAddInstallments] = useState<CustomInstallmentDraft | null>(null);
  const [addQty, setAddQty] = useState("1");
  const [addCustomPrice, setAddCustomPrice] = useState("");
  const [itemBusy, setItemBusy] = useState(false);
  const [itemError, setItemError] = useState<string | null>(null);

  // ── Extra lines (addons / manually defined) on an order line ──
  const [extraItemId, setExtraItemId] = useState("");
  const [extraAddonId, setExtraAddonId] = useState("");
  const [extraTitle, setExtraTitle] = useState("");
  const [extraPrice, setExtraPrice] = useState("");
  const [extraQty, setExtraQty] = useState("1");
  const [extraBusy, setExtraBusy] = useState(false);
  const [extraError, setExtraError] = useState<string | null>(null);
  const [addonOptions, setAddonOptions] = useState<
    { id: string; titleFa: string; priceToman: number }[]
  >([]);

  // ── Order notes ──
  const [noteText, setNoteText] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  // ── Order status management ──
  const [nextStatus, setNextStatus] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusNote, setStatusNote] = useState("");

  // ── Installment editing ──
  const [editingInstallment, setEditingInstallment] = useState<string | null>(null);
  const [instAmount, setInstAmount] = useState("");
  const [instBusy, setInstBusy] = useState(false);

  const fetchOrder = useCallback((silent = false) => {
    let cancelled = false;
    if (!silent) setLoading(true);
    setError(null);
    api.orders
      .get(id)
      .then((res) => {
        if (!cancelled) setOrder(res as unknown as OrderDetail);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت سفارش");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [api, id]);

  useEffect(() => fetchOrder(), [fetchOrder]);

  // Reset the status selector whenever the order changes.
  useEffect(() => {
    setNextStatus("");
    setStatusNote("");
  }, [order?.id, order?.orderStatus]);

  const canEditItems = order?.paymentStatus === "pending" || order?.paymentStatus === "partially_paid";

  // Load product options once for the add-item form.
  useEffect(() => {
    if (!canEditItems || productOptions.length) return;
    api.products
      .list({ pageSize: 100 })
      .then((res) => {
        const pag = res as unknown as { data?: { id: string; titleFa: string }[] };
        setProductOptions(pag.data ?? []);
      })
      .catch(() => undefined);
  }, [api, canEditItems, productOptions.length]);

  // Default the extra-line target to the first order line and reload that
  // line's product addons whenever the chosen line changes.
  useEffect(() => {
    if (!order?.items.length) return;
    setExtraItemId((current) =>
      current && order.items.some((i) => i.id === current) ? current : order.items[0].id
    );
  }, [order?.items]);

  const extraProductId = order?.items.find((i) => i.id === extraItemId)?.product?.id ?? "";

  useEffect(() => {
    setExtraAddonId("");
    setAddonOptions([]);
    if (!canEditItems || !extraProductId) return;
    let cancelled = false;
    api.products.addons
      .list(extraProductId)
      .then((addons) => {
        if (cancelled) return;
        setAddonOptions(
          (addons ?? [])
            .filter((a) => a.isActive)
            .map((a) => ({ id: a.id, titleFa: a.titleFa, priceToman: a.priceToman }))
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, canEditItems, extraProductId]);

  const verify = useCallback(
    async (action: "approve" | "reject") => {
      setActing(true);
      setError(null);
      try {
        await api.orders.verifyReceipt(id, {
          action,
          ...(action === "reject" && rejectReason ? { reason: rejectReason } : {}),
        });
        setRejecting(false);
        setRejectReason("");
        fetchOrder();
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطا در ثبت بررسی");
      } finally {
        setActing(false);
      }
    },
    [api, id, rejectReason, fetchOrder]
  );

  const addItem = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!addProductId || itemBusy) return;
      const terms = addInstallments ? parseCustomInstallmentDraft(addInstallments) : null;
      if (terms && !terms.success) {
        setItemError("تعداد پرداخت‌ها، درصد پیش‌پرداخت و فاصلهٔ سررسیدها را بررسی کنید.");
        return;
      }
      setItemBusy(true);
      setItemError(null);
      try {
        const body: AddOrderItemBody = {
          productId: addProductId,
          quantity: Math.max(1, Number(addQty) || 1),
          ...(terms ? { customInstallmentTerms: terms.data } : {}),
        };
        if (addCustomPrice.trim()) {
          body.unitPriceToman = Number(addCustomPrice);
        }
        await api.orders.addItem(id, body);
        setAddProductId("");
        setAddQty("1");
        setAddCustomPrice("");
        setAddInstallments(null);
        fetchOrder();
      } catch (err) {
        setItemError(err instanceof Error ? err.message : "خطا در افزودن آیتم");
      } finally {
        setItemBusy(false);
      }
    },
    [api, id, addProductId, addQty, addCustomPrice, addInstallments, itemBusy, fetchOrder]
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      setItemBusy(true);
      setItemError(null);
      try {
        await api.orders.removeItem(id, itemId);
        fetchOrder();
      } catch (err) {
        setItemError(err instanceof Error ? err.message : "خطا در حذف آیتم");
      } finally {
        setItemBusy(false);
      }
    },
    [api, id, fetchOrder]
  );

  const addExtra = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!extraItemId) return;
      setExtraBusy(true);
      setExtraError(null);
      try {
        const body: {
          addonId?: string;
          titleFa?: string;
          priceToman?: number;
          quantity: number;
        } = { quantity: Math.max(1, Number(extraQty) || 1) };
        if (extraAddonId) {
          body.addonId = extraAddonId;
        } else {
          if (!extraTitle.trim()) {
            setExtraError("عنوان آیتم دستی را وارد کنید.");
            return;
          }
          body.titleFa = extraTitle.trim();
          body.priceToman = Math.max(0, Number(extraPrice) || 0);
        }
        await api.orders.addExtra(id, extraItemId, body);
        setExtraAddonId("");
        setExtraTitle("");
        setExtraPrice("");
        setExtraQty("1");
        fetchOrder(true);
      } catch (err) {
        setExtraError(err instanceof Error ? err.message : "خطا در افزودن آیتم اضافه");
      } finally {
        setExtraBusy(false);
      }
    },
    [api, id, extraItemId, extraAddonId, extraTitle, extraPrice, extraQty, fetchOrder]
  );

  const removeExtra = useCallback(
    async (itemId: string, extraId: string) => {
      setExtraBusy(true);
      setExtraError(null);
      try {
        await api.orders.removeExtra(id, itemId, extraId);
        fetchOrder(true);
      } catch (err) {
        setExtraError(err instanceof Error ? err.message : "خطا در حذف آیتم اضافه");
      } finally {
        setExtraBusy(false);
      }
    },
    [api, id, fetchOrder]
  );

  const addNote = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const note = noteText.trim();
      if (!note) return;
      setNoteBusy(true);
      setNoteError(null);
      try {
        await api.orders.addNote(id, { note });
        setNoteText("");
        fetchOrder(true);
      } catch (err) {
        setNoteError(err instanceof Error ? err.message : "خطا در ثبت یادداشت");
      } finally {
        setNoteBusy(false);
      }
    },
    [api, id, noteText, fetchOrder]
  );

  const applyStatus = useCallback(async () => {
    if (!nextStatus && !statusNote.trim()) return;
    setStatusBusy(true);
    setError(null);
    try {
      await api.orders.updateStatus(id, {
        ...(nextStatus ? { orderStatus: nextStatus as OrderStatus } : {}),
        ...(statusNote.trim() ? { internalNote: statusNote.trim() } : {}),
      });
      setStatusNote("");
      fetchOrder();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در تغییر وضعیت سفارش");
    } finally {
      setStatusBusy(false);
    }
  }, [api, id, nextStatus, statusNote, fetchOrder]);

  const saveInstallment = useCallback(
    async (instId: string) => {
      setInstBusy(true);
      setError(null);
      try {
        await api.installments.update(instId, {
          ...(instAmount ? { amountToman: Number(instAmount) } : {}),
        });
        setEditingInstallment(null);
        fetchOrder();
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطا در ویرایش قسط");
      } finally {
        setInstBusy(false);
      }
    },
    [api, instAmount, fetchOrder]
  );

  const markInstallmentPaid = useCallback(
    async (instId: string) => {
      setInstBusy(true);
      setError(null);
      try {
        await api.installments.update(instId, { markPaid: true });
        fetchOrder();
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطا در تسویهٔ دستی قسط");
      } finally {
        setInstBusy(false);
      }
    },
    [api, fetchOrder]
  );

  const markInstallmentUnpaid = useCallback(
    async (instId: string) => {
      setInstBusy(true);
      setError(null);
      try {
        await api.installments.update(instId, { markPaid: false });
        fetchOrder();
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطا در لغو تسویهٔ قسط");
      } finally {
        setInstBusy(false);
      }
    },
    [api, fetchOrder]
  );

  const verifyInstallment = useCallback(
    async (instId: string, action: "approve" | "reject") => {
      setInstBusy(true);
      setError(null);
      try {
        const updated = await api.installments.verify(instId, { action });
        setOrder((prev) => prev ? {
          ...prev,
          installments: prev.installments.map((inst) =>
            inst.id === instId ? { ...inst, status: updated.status, paidAt: updated.paidAt } : inst),
          payments: prev.payments.map((payment) =>
            payment.id === updated.paymentId
              ? { ...payment, status: action === "approve" ? "succeeded" : "rejected" }
              : payment),
        } : prev);
        fetchOrder(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطا در بررسی رسید قسط");
      } finally {
        setInstBusy(false);
      }
    },
    [api, fetchOrder]
  );

  if (loading) return <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>;
  if (error && !order) return <ErrorBox message={error} />;
  if (!order) return null;

  const isTorobPay = order.paymentMethod === "torob_pay";
  const isClosed = ["cancelled", "refunded"].includes(order.orderStatus);
  const torobCancelLabel = order.paymentStatus === "paid" ? "لغو و استرداد وجه" : "لغو سفارش ترب‌پی";
  const deleteLabel = isTorobPay ? torobCancelLabel : "حذف یا لغو سفارش";
  const pendingPayments = order.payments.filter((p) => ["pending", "under_review"].includes(p.status));
  const canVerify = pendingPayments.length > 0;

  // Group installments by their source order item (per product).
  const titleByItemId = new Map(order.items.map((i) => [i.id, i.titleFa]));
  const groupedInstallments = order.installments.reduce<Record<string, OrderInstallment[]>>(
    (acc, inst) => {
      const key = (inst.orderItemId && titleByItemId.get(inst.orderItemId)) || "سایر اقساط";
      (acc[key] ??= []).push(inst);
      return acc;
    },
    {}
  );

  return (
    <div className="mx-auto max-w-5xl">
      {error && <ErrorBox message={error} />}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/orders" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50" aria-label="بازگشت">
            <ArrowRight className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900" dir="ltr">{order.orderNumber}</h1>
              <Badge tone={statusMeta(PAYMENT_STATUS, order.paymentStatus).tone}>{statusMeta(PAYMENT_STATUS, order.paymentStatus).label}</Badge>
              <Badge tone={statusMeta(ORDER_STATUS, order.orderStatus).tone}>{statusMeta(ORDER_STATUS, order.orderStatus).label}</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              ثبت‌شده در {formatDateFa(order.createdAt, { includeTime: true })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 shadow-xs hover:bg-blue-100 active:scale-95 transition-all cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>ویرایش سفارش</span>
          </button>
          {(!isTorobPay || !isClosed) && <button
            type="button"
            onClick={() => {
              setDeleteModalOpen(true);
              setDeleteError(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 shadow-xs hover:bg-rose-100 active:scale-95 transition-all cursor-pointer"
          >
            {isTorobPay ? <XCircle className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
            <span>{deleteLabel}</span>
          </button>}
        </div>
      </header>

      {order.torobPayTransactionId !== undefined && (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">شناسه تراکنش ترب‌پی</h2>
          {order.torobPayTransactionId ? (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <code dir="ltr" className="max-w-full select-all break-all rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  {order.torobPayTransactionId}
                </code>
                <button
                  type="button"
                  className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                  onClick={async () => {
                    const transactionId = order.torobPayTransactionId;
                    if (!transactionId) return;
                    try {
                      await navigator.clipboard.writeText(transactionId);
                      setTorobCopyFeedback({ id: transactionId, message: "شناسه کپی شد." });
                    } catch {
                      setTorobCopyFeedback({ id: transactionId, message: "کپی خودکار انجام نشد. شناسه را دستی کپی کنید." });
                    }
                  }}
                >
                  کپی شناسه
                </button>
              </div>
              <p role="status" className="text-xs text-slate-600">
                {torobCopyFeedback?.id === order.torobPayTransactionId ? torobCopyFeedback.message : ""}
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-600">برای این سفارش شناسه‌ای ثبت نشده است.</p>
          )}
        </section>
      )}

      {canVerify && (
        <div className="mb-6 rounded-xl border border-sky-200 bg-sky-50 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-sky-800"><ReceiptText className="h-4 w-4" />رسید پرداخت در انتظار بررسی</div>
          <p className="mt-1 text-xs text-sky-700">صحت تصویر رسید را با مبلغ سفارش مقایسه و سپس تأیید یا رد کنید.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" disabled={acting} onClick={() => verify("approve")} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60">
              <CheckCircle2 className="h-4 w-4" />تأیید رسید
            </button>
            {rejecting ? (
              <div className="flex items-center gap-2">
                <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="دلیل رد (اختیاری)" className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100" />
                <button type="button" disabled={acting} onClick={() => verify("reject")} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"><XCircle className="h-4 w-4" />تأیید رد</button>
                <button type="button" onClick={() => setRejecting(false)} className="rounded-lg px-2 py-2 text-xs text-slate-500 hover:text-slate-700">انصراف</button>
              </div>
            ) : (
              <button type="button" onClick={() => setRejecting(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"><XCircle className="h-4 w-4" />رد رسید</button>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-3">
          <OrderShipmentsEditor orderId={order.id} orderStatus={order.orderStatus} shipments={order.shipments} onSaved={() => fetchOrder(true)} />
        </div>
        <div className="lg:col-span-2 space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">اقلام سفارش</h2>
              {canEditItems && (
                <span className="text-[11px] font-medium text-sky-600">قابل ویرایش تا پیش از پرداخت</span>
              )}
            </div>
            <div className="divide-y divide-slate-100">
              {order.items.map((item) => (
                <div key={item.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-slate-800">{item.titleFa}</span>
                        {item.hasAddons ? <Puzzle className="h-3.5 w-3.5 shrink-0 text-violet-500" /> : null}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                        {item.campaign ? <span className="text-violet-500">{item.campaign.titleFa}</span> : null}
                        <span>{item.product?.publisher?.nameFa}</span>
                        {item.shippingMethod ? (
                          <span className="text-slate-500">
                            ارسال: {item.shippingMethod.nameFa}
                          </span>
                        ) : null}
                      </div>
                      {item.addonLines && item.addonLines.length > 0 ? (
                        <ul className="mt-1.5 space-y-0.5 border-s border-2 border-violet-100 ps-2.5">
                          {item.addonLines.map((a) => (
                            <li key={a.id} className="flex items-center gap-1.5 text-[11px] text-violet-700">
                              <Puzzle className="h-3 w-3 shrink-0" />
                              <span>{a.titleFa}{a.quantity > 1 ? ` × ${formatNumberFa(a.quantity)}` : ""}</span>
                              <span className="tabular-nums text-slate-400">{formatToman(a.priceToman * a.quantity)}</span>
                              {canEditItems ? (
                                <button
                                  type="button"
                                  disabled={extraBusy}
                                  onClick={() => removeExtra(item.id, a.id)}
                                  title="حذف این آیتم اضافه"
                                  aria-label={`حذف ${a.titleFa}`}
                                  className="rounded p-0.5 text-violet-300 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-left">
                        <div className="text-sm font-semibold text-slate-900 tabular-nums">{formatToman(item.lineTotalToman)}</div>
                        <div className="text-[11px] text-slate-400">
                          {formatNumberFa(item.unitPriceToman)} × {formatNumberFa(item.quantity)}
                          {item.addonsTotalToman ? ` + ${formatToman(item.addonsTotalToman)} افزونه` : ""}
                        </div>
                      </div>
                      {canEditItems && (
                        <button
                          type="button"
                          disabled={itemBusy}
                          onClick={() => removeItem(item.id)}
                          title="حذف آیتم"
                          aria-label={`حذف ${item.titleFa}`}
                          className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
              <div className="flex justify-between text-slate-500"><span>جمع اقلام</span><span className="tabular-nums">{formatToman(order.totalItemsToman)}</span></div>
              {order.discountToman > 0 && <div className="flex justify-between text-emerald-600"><span>تخفیف {order.couponCode ? `(${order.couponCode})` : ""}</span><span className="tabular-nums">−{formatToman(order.discountToman)}</span></div>}
              <div className="flex justify-between text-slate-500"><span>هزینه ارسال</span><span className="tabular-nums">{formatToman(order.shippingFeeToman)}</span></div>
              <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-900"><span>مبلغ قابل پرداخت</span><span className="tabular-nums">{formatToman(order.finalPayableToman)}</span></div>
            </div>

            {itemError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{itemError}</p>}

            {canEditItems && (
              <form onSubmit={addItem} className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-3">
                <div className="min-w-48 flex-1">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">افزودن آیتم جدید</label>
                  <select
                    aria-label="انتخاب محصول"
                    value={addProductId}
                    onChange={(e) => setAddProductId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-400"
                  >
                    <option value="">انتخاب محصول…</option>
                    {productOptions.map((p) => (
                      <option key={p.id} value={p.id}>{p.titleFa}</option>
                    ))}
                  </select>
                </div>
                <div className="w-16">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">تعداد</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={addQty}
                    onChange={(e) => setAddQty(e.target.value)}
                    aria-label="تعداد"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-center text-xs tabular-nums outline-none focus:border-indigo-400"
                  />
                </div>
                <div className="w-32">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">قیمت واحد (اختیاری)</label>
                  <input
                    type="number"
                    placeholder="پیش‌فرض"
                    value={addCustomPrice}
                    onChange={(e) => setAddCustomPrice(e.target.value)}
                    aria-label="قیمت واحد به تومان"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums outline-none focus:border-indigo-400"
                  />
                </div>
                <CustomInstallmentFields draft={addInstallments} onChange={setAddInstallments} disabled={itemBusy} />
                <button
                  type="submit"
                  disabled={itemBusy || !addProductId}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />افزودن
                </button>
              </form>
            )}

            {canEditItems && (
              <form
                onSubmit={addExtra}
                className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-violet-200 bg-violet-50/40 p-3"
              >
                <div className="min-w-40 flex-1">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                    افزودن افزودنی / آیتم دستی به
                  </label>
                  <select
                    value={extraItemId}
                    onChange={(e) => setExtraItemId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-violet-400"
                  >
                    {order.items.map((i) => (
                      <option key={i.id} value={i.id}>{i.titleFa}</option>
                    ))}
                  </select>
                </div>
                <div className="min-w-40 flex-1">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                    افزودنی
                  </label>
                  <select
                    value={extraAddonId}
                    onChange={(e) => setExtraAddonId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-violet-400"
                  >
                    <option value="">— آیتم دستی —</option>
                    {addonOptions.map((a) => (
                      <option key={a.id} value={a.id}>{a.titleFa} ({formatToman(a.priceToman)})</option>
                    ))}
                  </select>
                </div>
                {!extraAddonId && (
                  <>
                    <div className="min-w-40 flex-1">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-500">عنوان آیتم</label>
                      <input
                        value={extraTitle}
                        onChange={(e) => setExtraTitle(e.target.value)}
                        placeholder="مثلاً بسته‌بندی ویژه"
                        maxLength={200}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-violet-400"
                      />
                    </div>
                    <div className="w-32">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-500">مبلغ واحد (تومان)</label>
                      <input
                        type="number"
                        min={0}
                        value={extraPrice}
                        onChange={(e) => setExtraPrice(e.target.value)}
                        aria-label="مبلغ واحد آیتم دستی"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums outline-none focus:border-violet-400"
                      />
                    </div>
                  </>
                )}
                <div className="w-16">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">تعداد</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={extraQty}
                    onChange={(e) => setExtraQty(e.target.value)}
                    aria-label="تعداد آیتم اضافه"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-center text-xs tabular-nums outline-none focus:border-violet-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={extraBusy || !extraItemId}
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-700 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />افزودن
                </button>
              </form>
            )}
            {extraError && (
              <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{extraError}</p>
            )}
          </section>

          {/* Order lifecycle management */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">مدیریت وضعیت سفارش</h2>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-52 flex-1">
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">تغییر وضعیت سفارش</label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-400"
                >
                  <option value="">— بدون تغییر —</option>
                  {ORDER_STATUS_OPTIONS.filter((s) => s && s !== order.orderStatus).map((s) => (
                    <option key={s} value={s}>{statusMeta(ORDER_STATUS, s).label}</option>
                  ))}
                </select>
              </div>
              <input
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="یادداشت داخلی (اختیاری)"
                className="min-w-40 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-400"
              />
              <button
                type="button"
                disabled={statusBusy || (!nextStatus && !statusNote.trim())}
                onClick={applyStatus}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
              >
                <RefreshCcw className="h-3.5 w-3.5" />اعمال
              </button>
            </div>
          </section>

          {/* Order notes */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <MessageSquare className="h-4 w-4 text-slate-400" />
              ثبت یادداشت روی سفارش
            </h2>
            <p className="mb-3 text-[11px] text-slate-400">
              یادداشت در تاریخچهٔ سفارش ثبت می‌شود و برای مشتری نمایش داده نمی‌شود.
            </p>
            <form onSubmit={addNote} className="flex flex-wrap items-end gap-2">
              <textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="مثلاً با مشتری تلفنی هماهنگ شد…"
                maxLength={1000}
                rows={1}
                className="min-w-52 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-400"
              />
              <button
                type="submit"
                disabled={noteBusy || !noteText.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                <MessageSquare className="h-3.5 w-3.5" />ثبت یادداشت
              </button>
            </form>
            {noteError && (
              <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{noteError}</p>
            )}
          </section>

          {order.payments.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">پرداخت‌ها</h2>
              <div className="space-y-2">
                {order.payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2.5">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                        {formatToman(p.amountToman)}
                        <Badge tone={statusMeta(PAYMENT_STATUS, p.status).tone}>{statusMeta(PAYMENT_STATUS, p.status).label}</Badge>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{PAYMENT_METHOD[p.method] ?? p.method} · {formatDateFa(p.createdAt)}</div>
                    </div>
                    {p.receiptImageUrl ? (
                      <a href={p.receiptImageUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50">
                        <ReceiptText className="h-3.5 w-3.5" />مشاهده رسید
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          )}

          {order.installments.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 flex items-center justify-between text-sm font-bold text-slate-900">
                <span>اقساط به تفکیک محصول</span>
                <span className="text-[11px] font-normal text-slate-400">مبلغ و تسویهٔ دستی هر قسط قابل ویرایش است</span>
              </h2>
              <div className="space-y-4">
                {Object.entries(groupedInstallments).map(([itemTitle, insts]) => (
                  <div key={itemTitle}>
                    <div className="mb-1.5 text-xs font-semibold text-violet-600">{itemTitle}</div>
                    <div className="divide-y divide-slate-100">
                      {insts.map((inst) => {
                        const receiptUrl =
                          inst.payment?.receiptImageUrl ||
                          (inst.paymentId ? order.payments.find((p) => p.id === inst.paymentId)?.receiptImageUrl : null);
                        const isUnderReview = inst.status === "under_review" || inst.status === "pending_review";

                        return (
                          <div key={inst.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                            <div className="text-slate-700">
                              <span className="font-medium">{inst.dueLabelFa ?? `قسط ${formatNumberFa(inst.installmentNumber)}`}</span>
                              <span className="ms-2 text-[11px] text-slate-400">{inst.dueAt ? formatDateFa(inst.dueAt) : ""}</span>
                              {inst.paidAt && inst.status === "paid" ? (
                                <span className="ms-2 text-[11px] text-emerald-600">تسویه در {formatDateFa(inst.paidAt)}</span>
                              ) : null}
                              {inst.payment?.trackingCode ? (
                                <span className="ms-2 text-[11px] text-slate-400 font-mono">کد: {inst.payment.trackingCode}</span>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {receiptUrl ? (
                                <a
                                  href={receiptUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
                                  title="مشاهده تصویر رسید این قسط"
                                >
                                  <ReceiptText className="h-3.5 w-3.5 text-indigo-600" />
                                  <span>مشاهده رسید</span>
                                </a>
                              ) : null}

                              {editingInstallment === inst.id ? (
                                <span className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    value={instAmount}
                                    onChange={(e) => setInstAmount(e.target.value)}
                                    aria-label="مبلغ قسط"
                                    className="w-32 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums outline-none focus:border-indigo-400"
                                  />
                                  <button
                                    type="button"
                                    disabled={instBusy}
                                    onClick={() => saveInstallment(inst.id)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
                                  >
                                    <Save className="h-3.5 w-3.5" />ذخیره
                                  </button>
                                  <button type="button" onClick={() => setEditingInstallment(null)} className="px-1.5 text-xs text-slate-400 hover:text-slate-600">انصراف</button>
                                </span>
                              ) : (
                                <>
                                  <span className="tabular-nums text-slate-800">{formatToman(inst.amountToman)}</span>
                                  <Badge tone={statusMeta(PAYMENT_STATUS, inst.status).tone}>{statusMeta(PAYMENT_STATUS, inst.status).label}</Badge>

                                  {isUnderReview ? (
                                    <span className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={instBusy}
                                        title="تأیید رسید قسط"
                                        onClick={() => verifyInstallment(inst.id, "approve")}
                                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        تأیید رسید
                                      </button>
                                      <button
                                        type="button"
                                        disabled={instBusy}
                                        title="رد رسید قسط"
                                        onClick={() => verifyInstallment(inst.id, "reject")}
                                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50"
                                      >
                                        <XCircle className="h-3.5 w-3.5" />
                                        رد
                                      </button>
                                    </span>
                                  ) : null}

                                  {inst.status !== "paid" ? (
                                    <>
                                      <button
                                        type="button"
                                        title="ویرایش مبلغ قسط"
                                        onClick={() => {
                                          setEditingInstallment(inst.id);
                                          setInstAmount(String(inst.amountToman));
                                        }}
                                        className="rounded-lg p-1 text-slate-300 transition-colors hover:bg-indigo-50 hover:text-indigo-600"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={instBusy}
                                        title="تسویهٔ دستی (بدون رسید)"
                                        onClick={() => markInstallmentPaid(inst.id)}
                                        className="rounded-lg p-1 text-slate-300 transition-colors hover:bg-emerald-50 hover:text-emerald-600 disabled:opacity-40"
                                      >
                                        <CheckCircle2 className="h-4 w-4" />
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={instBusy}
                                      title="لغو تسویه (تغییر به پرداخت‌نشده)"
                                      onClick={() => markInstallmentUnpaid(inst.id)}
                                      className="rounded-lg p-1 text-slate-300 transition-colors hover:bg-amber-50 hover:text-amber-600 disabled:opacity-40"
                                    >
                                      <RotateCcw className="h-4 w-4" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="space-y-4">
          {/* Customer info */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">مشتری</h2>
            <div className="space-y-1.5 text-sm">
              {/* Account identity: the real name first, the display name (a
                  nickname) only as a fallback. The recipient/parcel name stays
                  in its own row below. */}
              <div className="font-medium text-slate-900">
                {order.customer?.user?.fullName || order.customer?.user?.displayName || order.recipientName || "—"}
              </div>
              <div dir="ltr" className="flex items-center gap-1.5 text-start text-xs text-slate-500">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                <span>{order.customer?.user?.phone ?? order.recipientPhone ?? "بدون شماره"}</span>
              </div>
            </div>
          </section>

          {/* Delivery & Shipping Address */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-indigo-600" />
                آدرس تحویل و اطلاعات گیرنده
              </h2>
            </div>
            {order.address ? (
              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">گیرنده:</span>
                  <span className="font-semibold text-slate-900">{order.address.recipientName || order.recipientName || "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">شماره تماس:</span>
                  <span dir="ltr" className="font-mono text-slate-700">{order.address.phone || order.recipientPhone || "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">استان / شهر:</span>
                  <span className="text-slate-800">{order.address.province} - {order.address.city}</span>
                </div>
                <div className="border-t border-slate-100 pt-2">
                  <span className="text-slate-400 block mb-1">نشانی کامل:</span>
                  <p className="leading-relaxed text-slate-800 bg-slate-50 p-2 rounded-lg border border-slate-100">
                    {order.address.fullAddress}
                  </p>
                </div>
                {order.address.postalCode && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-400">کد پستی:</span>
                    <span dir="ltr" className="font-mono text-slate-700 tracking-wider">{order.address.postalCode}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-400">
                {order.recipientName ? (
                  <div className="space-y-1">
                    <div>گیرنده: <strong className="text-slate-700">{order.recipientName}</strong></div>
                    {order.recipientPhone && <div dir="ltr">تلفن: {order.recipientPhone}</div>}
                  </div>
                ) : (
                  "آدرس پستی برای این سفارش ثبت نشده است."
                )}
              </div>
            )}
          </section>

          {/* Customer Note */}
          {order.customerNotes && (
            <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
              <h2 className="mb-2 text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4 text-amber-600" />
                یادداشت مشتری
              </h2>
              <p className="text-xs leading-relaxed text-amber-900 whitespace-pre-wrap">
                {order.customerNotes}
              </p>
            </section>
          )}

          {/* Internal Notes */}
          {order.internalNotes && (
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
              <h2 className="mb-2 text-xs font-bold text-slate-700">یادداشت داخلی</h2>
              <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">
                {order.internalNotes}
              </p>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">تاریخچه سفارش</h2>
            <ol className="space-y-3">
              {order.events.map((ev) => (
                <li key={ev.id} className="relative flex gap-3">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                  <div>
                    <div className="text-xs text-slate-700">{ev.note ?? "—"}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{formatDateFa(ev.createdAt)}</div>
                  </div>
                </li>
              ))}
              {order.events.length === 0 && <li className="text-xs text-slate-400">رویدادی ثبت نشده است.</li>}
            </ol>
          </section>
        </div>
      </div>

      {/* Edit Order Modal */}
      <OrderEditModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        onSaved={fetchOrder}
        order={order}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteModalOpen}
        onClose={() => !deleteBusy && setDeleteModalOpen(false)}
        title={isTorobPay ? torobCancelLabel : "تأیید حذف یا لغو سفارش"}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-amber-800 border border-amber-200">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold">
                {isTorobPay
                  ? `سفارش شماره «${order.orderNumber}» لغو شود؟`
                  : `آیا از حذف یا لغو سفارش شماره «${order.orderNumber}» اطمینان دارید؟`}
              </p>
              <p className="text-amber-700">
                {isTorobPay
                  ? "در صورت پرداخت موفق، وجه از طریق ترب‌پی مسترد می‌شود. سابقهٔ سفارش در پنل حفظ می‌شود."
                  : "اگر برای این سفارش پرداخت موفق یا مرسوله ثبت شده باشد، جهت حفظ انطباق مالی وضعیت سفارش به «لغو شده» تغییر می‌یابد و بایگانی می‌شود."}
              </p>
            </div>
          </div>

          {deleteError && (
            <p className="rounded-lg bg-red-50 p-2 text-xs text-red-600">{deleteError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={deleteBusy}
              onClick={() => setDeleteModalOpen(false)}
              className={ghostBtn}
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={deleteBusy}
              onClick={handleDeleteConfirm}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              {deleteBusy ? "در حال انجام…" : isTorobPay ? torobCancelLabel : "تأیید و حذف سفارش"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
