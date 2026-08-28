"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ReceiptText, XCircle } from "lucide-react";
import type { PaymentInstallment } from "@onito/shared-types";
import { useParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, formatToman, statusMeta, PAYMENT_STATUS, PAYMENT_METHOD } from "@/lib/format";
import { Badge, ErrorBox, Spinner } from "@/components/ui";

type Detail = PaymentInstallment & {
  order?: { id: string; orderNumber: string; paymentStatus: string; orderStatus: string; customer?: { user?: { displayName?: string | null; phone?: string | null } | null } | null } | null;
  orderItem?: { titleFa?: string | null; product?: { titleFa?: string | null } | null } | null;
  paymentPlan?: { nameFa?: string | null } | null;
  payment?: { id: string; status: string; method: string; amountToman?: number; receiptImageUrl?: string | null; trackingCode?: string | null; reviewedAt?: string | null; createdAt: string } | null;
};

export default function InstallmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { api } = useAuth();
  const [item, setItem] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.installments.get(id).then((result) => {
      if (!cancelled) setItem(result as unknown as Detail);
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت قسط");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [api, id]);

  useEffect(() => load(), [load]);

  async function verify(action: "approve" | "reject") {
    if (!item) return;
    const reason = action === "reject" ? window.prompt("دلیل رد رسید را وارد کنید:") : undefined;
    if (action === "reject" && reason === null) return;
    setActing(true);
    setError(null);
    try {
      await api.installments.verify(id, { action, ...(reason ? { reason } : {}) });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در بررسی رسید قسط");
    } finally {
      setActing(false);
    }
  }

  if (loading) return <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>;
  if (error) return <ErrorBox message={error} />;
  if (!item) return null;

  const canReview = item.status === "under_review" || item.status === "pending";
  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/installments" aria-label="بازگشت" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"><ArrowRight className="h-4 w-4" /></Link>
          <div><div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold text-slate-900">{item.dueLabelFa ?? `قسط ${item.installmentNumber}`}</h1><Badge tone={statusMeta(PAYMENT_STATUS, item.status).tone}>{statusMeta(PAYMENT_STATUS, item.status).label}</Badge></div><p className="mt-1 text-xs text-slate-500">سفارش <span dir="ltr">{item.order?.orderNumber ?? "—"}</span></p></div>
        </div>
        {canReview && item.payment ? <div className="flex items-center gap-2"><button type="button" disabled={acting} onClick={() => verify("approve")} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"><CheckCircle2 className="h-4 w-4" />تأیید رسید</button><button type="button" disabled={acting} onClick={() => verify("reject")} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"><XCircle className="h-4 w-4" />رد رسید</button></div> : null}
      </header>

      <div className="grid gap-4 lg:grid-cols-3"><div className="space-y-4 lg:col-span-2"><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">جزئیات قسط</h2><dl className="space-y-2.5 text-sm"><div className="flex justify-between"><dt className="text-slate-500">مبلغ</dt><dd className="font-semibold tabular-nums">{formatToman(item.amountToman)}</dd></div><div className="flex justify-between"><dt className="text-slate-500">سررسید</dt><dd>{formatDateFa(item.dueAt)}</dd></div><div className="flex justify-between"><dt className="text-slate-500">تاریخ پرداخت</dt><dd>{formatDateFa(item.paidAt)}</dd></div><div className="flex justify-between"><dt className="text-slate-500">طرح پرداخت</dt><dd>{item.paymentPlan?.nameFa ?? "—"}</dd></div></dl></section>{item.payment ? <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">پرداخت و رسید</h2><dl className="space-y-2.5 text-sm"><div className="flex justify-between"><dt className="text-slate-500">روش</dt><dd>{PAYMENT_METHOD[item.payment.method] ?? item.payment.method}</dd></div><div className="flex justify-between"><dt className="text-slate-500">وضعیت پرداخت</dt><dd><Badge tone={statusMeta(PAYMENT_STATUS, item.payment.status).tone}>{statusMeta(PAYMENT_STATUS, item.payment.status).label}</Badge></dd></div>{item.payment.trackingCode ? <div className="flex justify-between"><dt className="text-slate-500">کد پیگیری</dt><dd dir="ltr">{item.payment.trackingCode}</dd></div> : null}<div className="flex justify-between"><dt className="text-slate-500">ثبت در</dt><dd>{formatDateFa(item.payment.createdAt)}</dd></div></dl>{item.payment.receiptImageUrl ? <a href={item.payment.receiptImageUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-indigo-600 hover:bg-slate-100"><ReceiptText className="h-4 w-4" />مشاهده تصویر رسید</a> : <p className="mt-4 text-xs text-slate-400">تصویری برای این پرداخت ثبت نشده است.</p>}</section> : <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">هنوز رسیدی برای این قسط ثبت نشده است.</section>}</div><div className="space-y-4"><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">سفارش</h2><Link href={`/orders/${item.order?.id ?? ""}`} className="font-medium text-indigo-600 hover:text-indigo-700"><span dir="ltr">{item.order?.orderNumber ?? "—"}</span></Link><div className="mt-2 text-xs text-slate-500">{item.orderItem?.product?.titleFa ?? item.orderItem?.titleFa ?? "—"}</div><div className="mt-2"><Badge tone={statusMeta(PAYMENT_STATUS, item.order?.paymentStatus).tone}>{statusMeta(PAYMENT_STATUS, item.order?.paymentStatus).label}</Badge></div></section><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">مشتری</h2><div className="text-sm text-slate-800">{item.order?.customer?.user?.displayName ?? "—"}</div><div dir="ltr" className="mt-1 text-start text-xs text-slate-400">{item.order?.customer?.user?.phone ?? ""}</div></section></div></div>
    </div>
  );
}
