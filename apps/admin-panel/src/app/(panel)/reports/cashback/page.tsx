"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Coins,
  RotateCcw,
  Wallet,
  ShoppingCart,
  AlertTriangle,
  Percent,
  ExternalLink,
} from "lucide-react";
import type { CashbackReport } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatNumberFa, formatDateFa } from "@/lib/format";
import { Spinner, ErrorBox, EmptyState, Badge, StatCard } from "@/components/ui";

const STATUS_META = {
  active: { label: "فعال", tone: "green" as const },
  partially_reversed: { label: "تا حدی برگشتی", tone: "amber" as const },
  fully_reversed: { label: "کاملاً برگشتی", tone: "red" as const },
};

/**
 * گزارش کش‌بک — چه مقدار کش‌بک اعطا شده، چه مقدارش برگشت خورده و چه مقدارش
 * هنوز سرِ سفارش‌ها باقی مانده. یک ردیف به‌ازای هر سفارشی که کش‌بک گرفته است.
 */
export default function CashbackReportPage() {
  const { api } = useAuth();
  const [report, setReport] = useState<CashbackReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.reports
      .cashback()
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت گزارش کش‌بک");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  const totals = report?.totals;
  // The wallet totals and the ledger must agree: Σ(رowهای خالص) == Σ(کیف پول‌ها).
  const driftToman =
    totals && totals.creditedToman != null ? totals.creditedToman - totals.netToman : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-xl font-bold text-slate-900">گزارش کش‌بک</h1>
        <p className="mt-1 text-xs text-slate-500">
          کش‌بکی که با تأیید هر پرداخت به کیف پول مشتری‌ها اضافه شده، و آن مقداری که با
          استرداد پرداخت برگشت خورده است. پایهٔ محاسبه فقط مبلغ کالا (پس از تخفیف) است —
          بدون هزینهٔ ارسال و بدون سود/کارمزد اقساط.
        </p>
      </header>

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : error ? (
        <ErrorBox message={error} />
      ) : !report || !totals ? (
        <EmptyState
          title="گزارشی موجود نیست"
          description="پس از تأیید پرداخت سفارش‌ها، کش‌بک این‌جا نمایش داده می‌شود."
        />
      ) : (
        <>
          {/* Policy — makes it obvious whether the engine is even paying out. */}
          <div
            className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 ${
              report.policy.isActive
                ? "border-emerald-200 bg-emerald-50"
                : "border-slate-200 bg-slate-50"
            }`}
          >
            <Percent
              className={`h-5 w-5 shrink-0 ${
                report.policy.isActive ? "text-emerald-600" : "text-slate-400"
              }`}
            />
            {report.policy.isActive ? (
              <p className="text-sm text-emerald-800">
                کش‌بک <span className="font-bold">فعال</span> است و با نرخ{" "}
                <span className="font-bold">{formatNumberFa(report.policy.ratePercent)}٪</span> روی
                مبلغ کالا پرداخت می‌شود.
              </p>
            ) : (
              <p className="text-sm text-slate-600">
                کش‌بک <span className="font-bold">غیرفعال</span> است؛ سفارش جدیدی کش‌بک نمی‌گیرد.
                می‌توانید از <Link href="/settings" className="font-medium text-indigo-600 hover:underline">تنظیمات</Link> روشنش کنید.
              </p>
            )}
            {report.rows[0] ? (
              <span className="ms-auto text-xs text-slate-400">
                آخرین رویداد: {formatDateFa(report.rows[0].lastAt)}
              </span>
            ) : null}
          </div>

          {/* Totals */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="کش‌بک اعطاشده"
              value={formatToman(totals.grantedToman)}
              hint={`${formatNumberFa(totals.grantedCount)} واریز تأییدشده`}
            />
            <StatCard
              label="کش‌بک برگشت‌خورده"
              value={formatToman(totals.reversedToman)}
              hint={`${formatNumberFa(totals.reversedCount)} مورد برگشت (استرداد پرداخت)`}
            />
            <StatCard
              label="کش‌بک خالص"
              value={formatToman(totals.netToman)}
              hint="اعطاشده منهای برگشتی — هزینهٔ واقعی سیستم"
            />
            <StatCard
              label="سفارش‌های دارای کش‌بک"
              value={formatNumberFa(totals.ordersCount)}
              hint="تعداد سفارش‌هایی که تا حالا کش‌بک گرفته‌اند"
            />
          </div>

          {totals.walletBalanceToman != null ? (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
              <Wallet className="h-5 w-5 shrink-0 text-slate-400" />
              <p className="text-xs text-slate-500">
                مجموع موجودی همهٔ کیف پول‌ها:{" "}
                <span className="font-bold text-slate-700">{formatToman(totals.walletBalanceToman)}</span>{" "}
                — این عدد شارژ دستی مدیر کل را هم در خود دارد، پس معیار کش‌بک نیست.
              </p>
            </div>
          ) : null}

          {driftToman !== 0 ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              <p className="text-sm text-amber-800">
                <span className="font-bold">اختلاف دفتر و کیف پول:</span> مجموع کش‌بک ثبت‌شده
                روی کیف پول‌ها ({formatToman(totals.creditedToman)}) با دفتر کش‌بک (
                {formatToman(totals.netToman)}) به اندازهٔ {formatToman(Math.abs(driftToman))}{" "}
                فرق دارد. معمولاً یعنی موجودیِ کش‌بکِ قدیمی (دادهٔ نمونه یا پیش از راه‌اندازی
                این دفتر)؛ اگر نه، یک واریز/برگشت روی کیف پول درست اعمال نشده است.
              </p>
            </div>
          ) : null}

          {/* Per-order ledger */}
          {report.rows.length === 0 ? (
            <EmptyState
              title="تا حالا کش‌بکی پرداخت نشده"
              description="با فعال بودن کش‌بک، به‌ازای هر پرداخت تأییدشده یک ردیف این‌جا اضافه می‌شود."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
                <Coins className="h-4 w-4 text-indigo-500" />
                <h2 className="text-sm font-bold text-slate-800">تفکیک به‌ازای هر سفارش</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">سفارش</th>
                      <th className="px-4 py-2.5 font-medium">مشتری</th>
                      <th className="px-4 py-2.5 font-medium">اعطاشده</th>
                      <th className="px-4 py-2.5 font-medium">برگشتی</th>
                      <th className="px-4 py-2.5 font-medium">خالص</th>
                      <th className="px-4 py-2.5 font-medium">تعداد واریز</th>
                      <th className="px-4 py-2.5 font-medium">آخرین رویداد</th>
                      <th className="px-4 py-2.5 font-medium">وضعیت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.map((row) => {
                      const meta = STATUS_META[row.status];
                      return (
                        <tr key={row.orderId} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <Link
                              href={`/orders/${row.orderId}`}
                              className="inline-flex items-center gap-1 font-mono text-xs font-medium text-indigo-600 hover:underline"
                            >
                              {row.orderNumber}
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-slate-800">{row.customerName}</div>
                            {row.customerPhone ? (
                              <div className="font-mono text-[11px] text-slate-400">
                                {row.customerPhone}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-emerald-700">
                            {formatToman(row.grantedToman)}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-rose-600">
                            {row.reversedToman > 0 ? formatToman(row.reversedToman) : "—"}
                          </td>
                          <td className="px-4 py-3 font-medium tabular-nums text-slate-900">
                            {formatToman(row.netToman)}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-slate-500">
                            {formatNumberFa(row.grantsCount)}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {formatDateFa(row.lastAt)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50 text-xs">
                    <tr>
                      <td className="px-4 py-3 font-bold text-slate-700" colSpan={2}>
                        <span className="inline-flex items-center gap-1.5">
                          <ShoppingCart className="h-3.5 w-3.5" />
                          مجموع {formatNumberFa(totals.ordersCount)} سفارش
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums text-emerald-700">
                        {formatToman(totals.grantedToman)}
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums text-rose-600">
                        {totals.reversedToman > 0 ? formatToman(totals.reversedToman) : "—"}
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums text-slate-900">
                        {formatToman(totals.netToman)}
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums text-slate-500">
                        {formatNumberFa(totals.grantedCount)}
                      </td>
                      <td className="px-4 py-3" colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          <p className="flex items-start gap-2 text-xs text-slate-400">
            <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            «برگشتی» یعنی پرداختی که کش‌بکش را گرفته بود بعداً استرداد شده و همان مقدار از
            کیف پول مشتری کسر شده است (تا سقف موجودی؛ کش‌بکی که خرج شده باشد قابل پس‌گرفتن نیست).
          </p>
        </>
      )}
    </div>
  );
}
