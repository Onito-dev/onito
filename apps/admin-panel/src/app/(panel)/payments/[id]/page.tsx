"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Undo2, ReceiptText } from "lucide-react";
import type { Payment } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
  statusMeta,
  PAYMENT_STATUS,
  PAYMENT_METHOD,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox } from "@/components/ui";

interface PaymentDetail extends Payment {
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
  installments?: Array<{
    id: string;
    installmentNumber: number;
    amountToman: number;
    dueAt?: string | null;
    dueLabelFa?: string | null;
    status: string;
    paidAt?: string | null;
  }>;
}

export default function PaymentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { api } = useAuth();

  const [payment, setPayment] = useState<PaymentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refunding, setRefunding] = useState(false);

  const fetchPayment = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.payments
      .get(id)
      .then((res) => {
        if (!cancelled) setPayment(res as unknown as PaymentDetail);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت پرداخت");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, id]);

  useEffect(() => fetchPayment(), [fetchPayment]);

  async function refund() {
    const confirmed = window.confirm("آیا از استرداد این پرداخت مطمئن هستید؟");
    if (!confirmed) return;
    setRefunding(true);
    setError(null);
    try {
      await api.payments.refund(id);
      fetchPayment();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در استرداد پرداخت");
    } finally {
      setRefunding(false);
    }
  }

  if (loading)
    return (
      <div className="flex justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  if (error) return <ErrorBox message={error} />;
  if (!payment) return null;

  const canRefund = payment.status === "succeeded";

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/payments"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50"
            aria-label="بازگشت"
          >
            <ArrowRight className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900" dir="ltr">
                {payment.id.slice(0, 8)}…
              </h1>
              <Badge tone={statusMeta(PAYMENT_STATUS, payment.status).tone}>
                {statusMeta(PAYMENT_STATUS, payment.status).label}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              سفارش <span dir="ltr">{payment.order?.orderNumber ?? "—"}</span> · ثبت{" "}
              {formatDateFa(payment.createdAt)}
            </p>
          </div>
        </div>
        {canRefund ? (
          <button
            type="button"
            disabled={refunding}
            onClick={refund}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
          >
            <Undo2 className="h-4 w-4" />
            استرداد پرداخت
          </button>
        ) : null}
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          {/* Main info */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">جزئیات پرداخت</h2>
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">مبلغ</dt>
                <dd className="font-semibold text-slate-900 tabular-nums">
                  {formatToman(payment.amountToman)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">روش پرداخت</dt>
                <dd>{PAYMENT_METHOD[payment.method] ?? payment.method}</dd>
              </div>
              {payment.trackingCode ? (
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">کد پیگیری</dt>
                  <dd dir="ltr">{payment.trackingCode}</dd>
                </div>
              ) : null}
              {payment.senderCardLast4 ? (
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">چهار رقم آخر کارت</dt>
                  <dd dir="ltr">{payment.senderCardLast4}</dd>
                </div>
              ) : null}
              {payment.referenceId ? (
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">شناسه مرجع</dt>
                  <dd dir="ltr" className="text-xs">{payment.referenceId}</dd>
                </div>
              ) : null}
              {payment.reviewedAt ? (
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">بررسی در</dt>
                  <dd>{formatDateFa(payment.reviewedAt)}</dd>
                </div>
              ) : null}
            </dl>

            {payment.receiptImageUrl ? (
              <div className="mt-4 rounded-lg border border-slate-100 bg-slate-50/60 p-3">
                <a
                  href={payment.receiptImageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700"
                >
                  <ReceiptText className="h-4 w-4" />
                  مشاهده تصویر رسید
                </a>
              </div>
            ) : null}
          </section>

          {/* Installments */}
          {payment.installments && payment.installments.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">اقساط مرتبط</h2>
              <div className="divide-y divide-slate-100">
                {payment.installments.map((inst) => (
                  <div key={inst.id} className="flex items-center justify-between py-2 text-sm">
                    <div className="text-slate-700">
                      {inst.dueLabelFa ?? `قسط ${formatNumberFa(inst.installmentNumber)}`}
                      <span className="ms-2 text-[11px] text-slate-400">
                        {inst.dueAt ? formatDateFa(inst.dueAt) : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums text-slate-800">{formatToman(inst.amountToman)}</span>
                      <Badge tone={statusMeta(PAYMENT_STATUS, inst.status).tone}>
                        {statusMeta(PAYMENT_STATUS, inst.status).label}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">سفارش</h2>
            <div className="space-y-1.5 text-sm">
              <Link
                href={`/orders/${payment.order?.id ?? ""}`}
                className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700"
              >
                <span dir="ltr">{payment.order?.orderNumber ?? "—"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Badge tone={statusMeta(PAYMENT_STATUS, payment.order?.paymentStatus).tone}>
                  {statusMeta(PAYMENT_STATUS, payment.order?.paymentStatus).label}
                </Badge>
              </div>
              <div className="text-xs text-slate-500">
                مبلغ نهایی:{" "}
                <span className="tabular-nums text-slate-800">
                  {formatToman(payment.order?.finalPayableToman)}
                </span>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">مشتری</h2>
            <div className="space-y-1 text-sm">
              <div className="text-slate-800">
                {payment.customer?.user?.displayName ?? "—"}
              </div>
              <div dir="ltr" className="text-start text-xs text-slate-400">
                {payment.customer?.user?.phone ?? ""}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
