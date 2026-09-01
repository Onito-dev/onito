"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, CheckCircle2, XCircle, ReceiptText } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
  statusMeta,
  ORDER_STATUS,
  PAYMENT_STATUS,
  PAYMENT_METHOD,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox } from "@/components/ui";

interface OrderItem {
  id: string;
  titleFa: string;
  unitPriceToman: number;
  quantity: number;
  lineTotalToman: number;
  product?: {
    id: string;
    titleFa: string;
    publisherId: string;
    publisher?: { nameFa: string } | null;
  } | null;
  campaign?: { titleFa: string } | null;
}

interface OrderPayment {
  id: string;
  amountToman: number;
  method: string;
  status: string;
  receiptImageUrl?: string | null;
  trackingCode?: string | null;
  senderCardLast4?: string | null;
  reviewedAt?: string | null;
  reviewerName?: string | null;
  createdAt: string;
}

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
}

interface OrderDetail {
  id: string;
  orderNumber: string;
  totalItemsToman: number;
  discountToman: number;
  shippingFeeToman: number;
  finalPayableToman: number;
  paymentStatus: string;
  orderStatus: string;
  recipientName?: string | null;
  recipientPhone?: string | null;
  couponCode?: string | null;
  createdAt: string;
  customer?: {
    user?: { displayName?: string | null; phone?: string | null } | null;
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);

  const fetchOrder = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.orders
      .get(id)
      .then((res) => {
        if (!cancelled) setOrder(res as unknown as OrderDetail);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت سفارش");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, id]);

  useEffect(() => fetchOrder(), [fetchOrder]);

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

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }
  if (error) return <ErrorBox message={error} />;
  if (!order) return null;

  const pendingPayments = order.payments.filter((p) =>
    ["pending", "under_review"].includes(p.status)
  );
  const canVerify = pendingPayments.length > 0;

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/orders"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50"
            aria-label="بازگشت به سفارش‌ها"
          >
            <ArrowRight className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900" dir="ltr">
                {order.orderNumber}
              </h1>
              <Badge tone={statusMeta(PAYMENT_STATUS, order.paymentStatus).tone}>
                {statusMeta(PAYMENT_STATUS, order.paymentStatus).label}
              </Badge>
              <Badge tone={statusMeta(ORDER_STATUS, order.orderStatus).tone}>
                {statusMeta(ORDER_STATUS, order.orderStatus).label}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              ثبت‌شده در {formatDateFa(order.createdAt)}
            </p>
          </div>
        </div>
      </header>

      {/* Receipt verification */}
      {canVerify ? (
        <div className="mb-6 rounded-xl border border-sky-200 bg-sky-50 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-sky-800">
            <ReceiptText className="h-4 w-4" />
            رسید پرداخت در انتظار بررسی
          </div>
          <p className="mt-1 text-xs text-sky-700">
            صحت تصویر رسید را با مبلغ سفارش مقایسه و سپس تأیید یا رد کنید.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={acting}
              onClick={() => verify("approve")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              تأیید رسید
            </button>
            {rejecting ? (
              <div className="flex items-center gap-2">
                <input
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="دلیل رد (اختیاری)"
                  className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100"
                />
                <button
                  type="button"
                  disabled={acting}
                  onClick={() => verify("reject")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                >
                  <XCircle className="h-4 w-4" />
                  تأیید رد
                </button>
                <button
                  type="button"
                  onClick={() => setRejecting(false)}
                  className="rounded-lg px-2 py-2 text-xs text-slate-500 hover:text-slate-700"
                >
                  انصراف
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setRejecting(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
              >
                <XCircle className="h-4 w-4" />
                رد رسید
              </button>
            )}
          </div>
        </div>
      ) : null}

      {/* Info + items */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">اقلام سفارش</h2>
            <div className="divide-y divide-slate-100">
              {order.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-800">
                      {item.titleFa}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                      {item.campaign ? (
                        <span className="text-violet-500">
                          {item.campaign.titleFa}
                        </span>
                      ) : null}
                      <span>{item.product?.publisher?.nameFa}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-left">
                    <div className="text-sm font-semibold text-slate-900 tabular-nums">
                      {formatToman(item.lineTotalToman)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {formatNumberFa(item.unitPriceToman)} × {formatNumberFa(item.quantity)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
              <div className="flex justify-between text-slate-500">
                <span>جمع اقلام</span>
                <span className="tabular-nums">{formatToman(order.totalItemsToman)}</span>
              </div>
              {order.discountToman > 0 ? (
                <div className="flex justify-between text-emerald-600">
                  <span>تخفیف {order.couponCode ? `(${order.couponCode})` : ""}</span>
                  <span className="tabular-nums">−{formatToman(order.discountToman)}</span>
                </div>
              ) : null}
              <div className="flex justify-between text-slate-500">
                <span>هزینه ارسال</span>
                <span className="tabular-nums">{formatToman(order.shippingFeeToman)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-900">
                <span>مبلغ قابل پرداخت</span>
                <span className="tabular-nums">{formatToman(order.finalPayableToman)}</span>
              </div>
            </div>
          </section>

          {/* Payments */}
          {order.payments.length > 0 ? (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">پرداخت‌ها</h2>
              <div className="space-y-2">
                {order.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2.5"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                        {formatToman(p.amountToman)}
                        <Badge tone={statusMeta(PAYMENT_STATUS, p.status).tone}>
                          {statusMeta(PAYMENT_STATUS, p.status).label}
                        </Badge>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[11px] text-slate-400">
                        <span>{PAYMENT_METHOD[p.method] ?? p.method}</span>
                        <span>{formatDateFa(p.createdAt)}</span>
                        {p.trackingCode ? <span dir="ltr">کد پیگیری: {p.trackingCode}</span> : null}
                        {p.senderCardLast4 ? <span dir="ltr">کارت: **** {p.senderCardLast4}</span> : null}
                      </div>
                      {p.reviewedAt ? (
                        <div className="mt-1 text-[11px] text-slate-500">
                          بررسی‌کننده: {p.reviewerName ?? "—"} · {formatDateFa(p.reviewedAt)}
                        </div>
                      ) : null}
                    </div>
                    {p.receiptImageUrl ? (
                      <a
                        href={p.receiptImageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                      >
                        <ReceiptText className="h-3.5 w-3.5" />
                        مشاهده رسید
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Installments */}
          {order.installments.length > 0 ? (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">اقساط</h2>
              <div className="divide-y divide-slate-100">
                {order.installments.map((inst) => (
                  <div key={inst.id} className="flex items-center justify-between py-2 text-sm">
                    <div className="text-slate-700">
                      {inst.dueLabelFa ?? `قسط ${formatNumberFa(inst.installmentNumber)}`}
                      <span className="ms-2 text-[11px] text-slate-400">
                        {inst.dueAt ? formatDateFa(inst.dueAt) : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums text-slate-800">
                        {formatToman(inst.amountToman)}
                      </span>
                      <Badge tone={statusMeta(PAYMENT_STATUS, inst.status).tone}>
                        {statusMeta(PAYMENT_STATUS, inst.status).label}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        {/* Side column */}
        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">مشتری</h2>
            <div className="space-y-1 text-sm">
              <div className="text-slate-800">
                {order.customer?.user?.displayName ?? order.recipientName ?? "—"}
              </div>
              <div dir="ltr" className="text-start text-xs text-slate-400">
                {order.customer?.user?.phone ?? order.recipientPhone ?? ""}
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">تاریخچه سفارش</h2>
            <ol className="space-y-3">
              {order.events.map((ev) => (
                <li key={ev.id} className="relative flex gap-3">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sky-500" />
                  <div>
                    <div className="text-xs text-slate-700">{ev.note ?? "—"}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {formatDateFa(ev.createdAt)}
                    </div>
                  </div>
                </li>
              ))}
              {order.events.length === 0 ? (
                <li className="text-xs text-slate-400">رویدادی ثبت نشده است.</li>
              ) : null}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
