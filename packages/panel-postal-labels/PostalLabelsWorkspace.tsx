"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import type { ApiClient } from "@onito/api-client";
import type { ProductSalesRow } from "@onito/shared-types";
import PostalLabels from "./PostalLabels";

export default function PostalLabelsWorkspace({ api, productId, viewerId, canUpdate, publisherView = false, orderLabel, paymentLabel }: {
  api: ApiClient;
  productId: string;
  viewerId?: string;
  canUpdate: boolean;
  publisherView?: boolean;
  orderLabel: (status: string) => string;
  paymentLabel: (status: string) => string;
}) {
  const [row, setRow] = useState<ProductSalesRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    api.reports.productSales({ productId }).then(report => {
      if (!cancelled) setRow(report.rows.find(item => item.productId === productId) ?? null);
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "دریافت سفارش‌ها انجام نشد.");
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [api, productId, revision]);

  return <div className="mx-auto w-full min-w-0 max-w-7xl space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-2">
        <Link href="/reports/product-sales" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-indigo-700 hover:text-indigo-900"><ArrowRight size={16} aria-hidden="true" />بازگشت به گزارش فروش</Link>
        <h1 className="text-2xl font-bold text-slate-900">ساخت برچسب پستی{row ? ` · ${row.titleFa}` : ""}</h1>
        <p className="text-sm leading-7 text-slate-600">مشخصات فرستنده، محتویات کارت و سفارش‌های موردنظر را تنظیم کنید؛ سپس پیش‌نمایش را ببینید و چاپ بگیرید.</p>
      </div>
      {error && <button type="button" onClick={() => setRevision(value => value + 1)} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700"><RefreshCw size={16} aria-hidden="true" />تلاش دوباره</button>}
    </header>
    {loading ? <div role="status" className="flex items-center justify-center gap-3 py-20 text-sm text-slate-600"><span aria-hidden="true" className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />در حال دریافت سفارش‌ها…</div>
      : error ? <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      : row ? <PostalLabels
          key={productId}
          api={api}
          productId={productId}
          orders={row.customerOrders ?? []}
          productTitle={row.titleFa}
          viewerId={viewerId}
          publisherName={publisherView ? row.publisherName ?? "" : undefined}
          canUpdate={canUpdate}
          orderLabel={orderLabel}
          paymentLabel={paymentLabel}
          onRecipientChanged={(id, recipient) => setRow(previous => previous ? { ...previous, customerOrders: previous.customerOrders?.map(order => order.orderId === id ? { ...order, ...recipient } : order) } : previous)}
          onStatusChanged={(id, orderStatus) => setRow(previous => previous ? { ...previous, customerOrders: previous.customerOrders?.map(order => order.orderId === id ? { ...order, orderStatus } : order) } : previous)}
        />
      : <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">سفارشی برای این محصول یافت نشد.</p>}
  </div>;
}
