"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import type { WalletSummary } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  statusMeta,
  ORDER_STATUS,
  PAYMENT_STATUS,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox, Field, inputCls, primaryBtn } from "@/components/ui";

interface CustomerOrder {
  id: string;
  orderNumber: string;
  finalPayableToman: number;
  paymentStatus: string;
  orderStatus: string;
  createdAt: string;
}

interface CustomerAddress {
  id: string;
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  fullAddress: string;
  isDefault: boolean;
}

interface CustomerDetail {
  id: string;
  totalOrders: number;
  totalSpentToman: number;
  firstOrderAt?: string | null;
  lastOrderAt?: string | null;
  internalNotes?: string | null;
  createdAt: string;
  user?: { id: string; phone?: string | null; displayName?: string | null; fullName?: string | null; email?: string | null; createdAt: string } | null;
  tagLinks?: Array<{ tag: { slug: string; nameFa: string } }>;
  addresses: CustomerAddress[];
  orders: CustomerOrder[];
}

export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { api } = useAuth();
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Wallet: customers can NEVER top up their own balance — finance adds money
  // here, and the balance can only be spent on NEW orders.
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [creditAmount, setCreditAmount] = useState("");
  const [creditNote, setCreditNote] = useState("");
  const [creditState, setCreditState] = useState<{ ok: boolean; message: string } | null>(null);
  const [crediting, setCrediting] = useState(false);

  const fetchData = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.customers
      .get(id)
      .then((res) => {
        if (!cancelled) setCustomer(res as unknown as CustomerDetail);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت اطلاعات مشتری");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [api, id]);

  useEffect(() => fetchData(), [fetchData]);

  const fetchWallet = useCallback(() => {
    let cancelled = false;
    setWalletLoading(true);
    api.wallet
      .forCustomer(id)
      .then((res) => {
        if (!cancelled) setWallet(res as unknown as WalletSummary);
      })
      .catch(() => {
        if (!cancelled) setWallet(null);
      })
      .finally(() => {
        if (!cancelled) setWalletLoading(false);
      });
    return () => { cancelled = true; };
  }, [api, id]);

  useEffect(() => fetchWallet(), [fetchWallet]);

  const handleCreditWallet = () => {
    const amountToman = Number(creditAmount.replace(/[^\d]/g, ""));
    if (!Number.isFinite(amountToman) || amountToman <= 0) {
      setCreditState({ ok: false, message: "مبلغ شارژ باید بزرگ‌تر از صفر باشد." });
      return;
    }
    setCrediting(true);
    setCreditState(null);
    api.wallet
      .credit({
        customerId: id,
        amountToman,
        titleFa: creditNote.trim() || undefined,
      })
      .then(() => {
        setCreditState({ ok: true, message: "موجودی کیف پول افزایش یافت." });
        setCreditAmount("");
        setCreditNote("");
        fetchWallet();
      })
      .catch((err: unknown) =>
        setCreditState({
          ok: false,
          message: err instanceof Error ? err.message : "شارژ کیف پول ناموفق بود.",
        }),
      )
      .finally(() => setCrediting(false));
  };

  if (loading) return <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>;
  if (error) return <ErrorBox message={error} />;
  if (!customer) return null;

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex items-center gap-3">
        <Link href="/customers" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50" aria-label="بازگشت">
          <ArrowRight className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {customer.user?.fullName || customer.user?.displayName || "—"}
          </h1>
          <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
            {customer.user?.phone && <span dir="ltr">{customer.user.phone}</span>}
            {customer.user?.email && <span>{customer.user.email}</span>}
            <span>عضویت: {formatDateFa(customer.user?.createdAt)}</span>
          </div>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">آخرین سفارش‌ها ({customer.orders.length})</h2>
            {customer.orders.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">هنوز سفارشی ثبت نشده است.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {customer.orders.map((o) => (
                  <Link key={o.id} href={`/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-slate-50/50 px-1 -mx-1 rounded">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900" dir="ltr">{o.orderNumber}</span>
                      <Badge tone={statusMeta(ORDER_STATUS, o.orderStatus).tone}>{statusMeta(ORDER_STATUS, o.orderStatus).label}</Badge>
                      <Badge tone={statusMeta(PAYMENT_STATUS, o.paymentStatus).tone}>{statusMeta(PAYMENT_STATUS, o.paymentStatus).label}</Badge>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-500">
                      <span className="tabular-nums text-slate-800">{formatToman(o.finalPayableToman)}</span>
                      <span>{formatDateFa(o.createdAt)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {customer.addresses.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">آدرس‌ها ({customer.addresses.length})</h2>
              <div className="space-y-2">
                {customer.addresses.map((a) => (
                  <div key={a.id} className={`rounded-lg border px-3 py-2.5 text-sm ${a.isDefault ? "border-indigo-200 bg-indigo-50/50" : "border-slate-100 bg-slate-50/60"}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-800">{a.recipientName}</span>
                      {a.isDefault && <Badge tone="blue">پیش‌فرض</Badge>}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{a.province}، {a.city} — {a.fullAddress}</div>
                    <div dir="ltr" className="mt-0.5 text-[11px] text-slate-400">{a.phone}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">آمار CRM</h2>
            <div className="space-y-3">
              <div className="flex justify-between text-sm"><span className="text-slate-500">مجموع خرید</span><span className="font-semibold tabular-nums text-slate-900">{formatToman(customer.totalSpentToman)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">تعداد سفارش‌ها</span><span className="font-semibold tabular-nums text-slate-900">{customer.totalOrders}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">اولین سفارش</span><span className="text-slate-800">{customer.firstOrderAt ? formatDateFa(customer.firstOrderAt) : "—"}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">آخرین سفارش</span><span className="text-slate-800">{customer.lastOrderAt ? formatDateFa(customer.lastOrderAt) : "—"}</span></div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">کیف پول</h2>
            {walletLoading ? (
              <div className="flex justify-center py-4"><Spinner className="h-5 w-5" /></div>
            ) : (
              <div className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">موجودی قابل استفاده</span>
                  <span className="font-semibold tabular-nums text-slate-900">{formatToman(wallet?.balanceToman ?? 0)}</span>
                </div>
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
                  مشتری نمی‌تواند کیف پول را خودش شارژ کند؛ موجودی فقط از این‌جا (یا کش‌بک سیستمی) اضافه می‌شود و صرفاً برای پرداخت کامل سفارش‌های جدید قابل استفاده است.
                </p>

                <div className="space-y-2">
                  <Field label="مبلغ شارژ (تومان)">
                    <input
                      className={inputCls}
                      value={creditAmount}
                      onChange={(e) => setCreditAmount(e.target.value)}
                      inputMode="numeric"
                      dir="ltr"
                      placeholder="500000"
                    />
                  </Field>
                  <Field label="توضیح (اختیاری)">
                    <input
                      className={inputCls}
                      value={creditNote}
                      onChange={(e) => setCreditNote(e.target.value)}
                      placeholder="شارژ اعتبار"
                    />
                  </Field>
                  <button className={primaryBtn} disabled={crediting} onClick={handleCreditWallet}>
                    {crediting ? "در حال ثبت…" : "افزایش موجودی"}
                  </button>
                  {creditState && (
                    <p className={`text-xs ${creditState.ok ? "text-emerald-600" : "text-rose-600"}`}>
                      {creditState.message}
                    </p>
                  )}
                </div>

                {wallet && wallet.transactions.length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-100 pt-3">
                    {wallet.transactions.slice(0, 5).map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">{tx.titleFa || "تراکنش کیف پول"}</span>
                        <span className="tabular-nums text-slate-800">{formatToman(tx.amountToman)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">تگ‌ها</h2>
            <div className="flex flex-wrap gap-1">
              {customer.tagLinks?.map((tl) => <Badge key={tl.tag.slug} tone="blue">{tl.tag.nameFa}</Badge>)}
              {(!customer.tagLinks || customer.tagLinks.length === 0) && <span className="text-xs text-slate-400">تگی ثبت نشده.</span>}
            </div>
          </section>

          {customer.internalNotes && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">یادداشت داخلی</h2>
              <p className="text-sm text-slate-600 whitespace-pre-wrap">{customer.internalNotes}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
