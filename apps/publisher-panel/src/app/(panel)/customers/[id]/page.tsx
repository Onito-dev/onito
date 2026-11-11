"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import CustomerEditor from "@/components/CustomerEditor";
import { ArrowRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  statusMeta,
  ORDER_STATUS,
  PAYMENT_STATUS,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox } from "@/components/ui";

interface CustomerOrder {
  id: string;
  orderNumber: string;
  finalPayableToman: number;
  paymentStatus: string;
  orderStatus: string;
  createdAt: string;
}

interface CustomerAddress {
  title?: string | null;
  postalCode?: string | null;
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

          <CustomerEditor customer={customer} onSaved={async () => { const value = await api.customers.get(id); setCustomer(value as unknown as CustomerDetail); }} />
        </div>


      </div>
    </div>
  );
}
