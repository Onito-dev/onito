"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Printer,
  Download,
  FileText,
  Puzzle,
  Package,
  ShoppingCart,
  Users,
  CheckSquare,
  Square,
  Search,
  CheckCircle2,
  Calendar,
  Phone,
  MapPin,
  Clock,
  Sparkles,
  Info,
  FileSpreadsheet
} from "lucide-react";
import type { ProductSalesRow, ProductSalesReport } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatNumberFa, formatDateFa } from "@/lib/format";
import { Spinner, ErrorBox } from "@/components/ui";

interface ExportColumnOptions {
  customerName: boolean;
  phone: boolean;
  provinceCity: boolean;
  fullAddress: boolean;
  postalCode: boolean;
  orderNumber: boolean;
  createdAt: boolean;
  gameQuantity: boolean;
  addonsList: boolean;
  lineTotal: boolean;
  paymentStatus: boolean;
  orderStatus: boolean;
  customerNotes: boolean;
}

const DEFAULT_COLUMNS: ExportColumnOptions = {
  customerName: true,
  phone: true,
  provinceCity: true,
  fullAddress: true,
  postalCode: true,
  orderNumber: true,
  createdAt: true,
  gameQuantity: true,
  addonsList: true,
  lineTotal: true,
  paymentStatus: true,
  orderStatus: false,
  customerNotes: false,
};

interface GameSalesExportModalProps {
  product: {
    id: string;
    titleFa: string;
    titleEn?: string | null;
    publisher?: { nameFa?: string } | null;
    publisherId?: string | null;
    priceToman?: number | null;
  };
  onClose: () => void;
  panelTitle?: string;
}

export default function GameSalesExportModal({
  product,
  onClose,
  panelTitle = "پنل مدیریت اونیتو",
}: GameSalesExportModalProps) {
  const { api } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [salesRow, setSalesRow] = useState<ProductSalesRow | null>(null);

  // Column toggles
  const [columns, setColumns] = useState<ExportColumnOptions>(DEFAULT_COLUMNS);

  // Filters & search
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api.reports
      .productSales({ productId: product.id })
      .then((res: ProductSalesReport) => {
        if (cancelled) return;
        const matched = res.rows.find((r) => r.productId === product.id);
        if (matched) {
          setSalesRow(matched);
        } else {
          // If no sales recorded yet for this product, construct an empty row
          setSalesRow({
            productId: product.id,
            titleFa: product.titleFa,
            titleEn: product.titleEn ?? undefined,
            publisherId: product.publisherId ?? "",
            publisherName: product.publisher?.nameFa ?? undefined,
            totalQuantity: 0,
            paidQuantity: 0,
            pendingQuantity: 0,
            ordersCount: 0,
            paidOrdersCount: 0,
            pendingOrdersCount: 0,
            ordersWithAddons: 0,
            addonsQuantity: 0,
            salesToman: 0,
            pendingToman: 0,
            addonsSalesToman: 0,
            installments: {
              scheduledToman: 0,
              paidToman: 0,
              outstandingToman: 0,
              overdueToman: 0,
              paidCount: 0,
              pendingCount: 0,
              overdueCount: 0,
              collectionRatePercent: 0,
            },
            cancelledQuantity: 0,
            cancelledOrdersCount: 0,
            addonsBreakdown: [],
            customerOrders: [],
          });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "خطا در دریافت آمار محصول");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [api, product.id, product.titleFa, product.titleEn, product.publisherId, product.publisher]);

  const toggleColumn = (col: keyof ExportColumnOptions) => {
    setColumns((prev) => ({ ...prev, [col]: !prev[col] }));
  };

  const selectAllColumns = (val: boolean) => {
    setColumns({
      customerName: val,
      phone: val,
      provinceCity: val,
      fullAddress: val,
      postalCode: val,
      orderNumber: val,
      createdAt: val,
      gameQuantity: val,
      addonsList: val,
      lineTotal: val,
      paymentStatus: val,
      orderStatus: val,
      customerNotes: val,
    });
  };

  const selectPostalEssential = () => {
    setColumns({
      customerName: true,
      phone: true,
      provinceCity: true,
      fullAddress: true,
      postalCode: true,
      orderNumber: true,
      createdAt: false,
      gameQuantity: true,
      addonsList: true,
      lineTotal: false,
      paymentStatus: false,
      orderStatus: false,
      customerNotes: true,
    });
  };

  const allOrders = salesRow?.customerOrders ?? [];

  const filteredOrders = useMemo(() => {
    return allOrders.filter((o) => {
      // Filter by ORDER status (وضعیت) — matching how sales are counted.
      if (statusFilter !== "all" && o.orderStatus !== statusFilter) {
        return false;
      }

      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.customerPhone && o.customerPhone.includes(q)) ||
        (o.city && o.city.toLowerCase().includes(q)) ||
        (o.province && o.province.toLowerCase().includes(q)) ||
        (o.fullAddress && o.fullAddress.toLowerCase().includes(q)) ||
        (o.postalCode && o.postalCode.includes(q)) ||
        o.addons.some((a) => a.titleFa.toLowerCase().includes(q))
      );
    });
  }, [allOrders, search, statusFilter]);

  // Totals over current filtered orders
  const filteredGameCopies = filteredOrders.reduce((sum, o) => sum + o.quantity, 0);
  const filteredAddonUnits = filteredOrders.reduce(
    (sum, o) => sum + o.addons.reduce((aSum, a) => aSum + a.quantity, 0),
    0
  );
  const filteredTotalSales = filteredOrders.reduce((sum, o) => sum + o.lineTotalToman, 0);
  const filteredPaidCopies = filteredOrders
    .filter((o) => ["paid", "verified_paid", "partially_paid"].includes(o.paymentStatus))
    .reduce((sum, o) => sum + o.quantity, 0);
  const filteredPendingCopies = filteredGameCopies - filteredPaidCopies;

  const orderStatusOptions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const o of allOrders) seen.set(o.orderStatus, (seen.get(o.orderStatus) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]);
  }, [allOrders]);

  /** Excel (xlsx-compatible CSV) export of the current filtered buyer list. */
  const handleExportExcel = () => {
    if (!salesRow) return;
    const esc = (v: string | number | null | undefined) => {
      const s = String(v ?? "");
      // Guard against formula injection and comma/newline breaks.
      return `"${s.replace(/"/g, '""')}"`;
    };
    const head = [
      "ردیف",
      "شماره سفارش",
      "نام خریدار",
      "تلفن",
      "استان",
      "شهر",
      "آدرس پستی",
      "کد پستی",
      "تعداد بازی",
      "افزونه‌ها",
      "مبلغ ردیف (تومان)",
      "وضعیت پرداخت",
      "وضعیت سفارش",
      "تاریخ",
      "یادداشت مشتری",
    ];
    const payLabel = (ps: string) =>
      ["paid", "verified_paid"].includes(ps)
        ? "پرداخت شده"
        : ps === "partially_paid"
          ? "پرداخت جزئی"
          : ps === "pending"
            ? "در انتظار پرداخت"
            : ps;
    const statusLabel: Record<string, string> = {
      pending_payment: "در انتظار پرداخت",
      in_review: "در حال بررسی",
      processing: "در حال پردازش",
      production: "در حال تولید",
      shipped: "ارسال شده",
      delivered: "تحویل شده",
      completed: "تکمیل شده",
      cancelled: "لغو شده",
      refunded: "مرجوع شده",
    };
    const rows = filteredOrders.map((o, idx) =>
      [
        idx + 1,
        o.orderNumber,
        o.customerName,
        o.customerPhone ?? "",
        o.province ?? "",
        o.city ?? "",
        o.fullAddress ?? "",
        o.postalCode ?? "",
        o.quantity,
        o.addons.map((a) => `${a.titleFa} x${a.quantity}`).join(" | "),
        o.lineTotalToman,
        payLabel(o.paymentStatus),
        statusLabel[o.orderStatus] ?? o.orderStatus,
        formatDateFa(o.createdAt),
        o.customerNotes ?? "",
      ]
        .map(esc)
        .join(",")
    );
    // BOM keeps Persian readable in Excel.
    const csv = "\uFEFF" + [head.map(esc).join(","), ...rows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-${salesRow.titleFa.replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Generate & Print PDF
  const handlePrintPdf = () => {
    if (!salesRow) return;

    const printWin = window.open("", "_blank");
    if (!printWin) {
      alert("لطفاً اجازه باز شدن پاپ‌آپ (Pop-up) مرورگر را صادر نمایید تا خروجی PDF باز شود.");
      return;
    }

    const reportDateFa = new Intl.DateTimeFormat("fa-IR", {
      dateStyle: "full",
      timeStyle: "short",
    }).format(new Date());

    const activeColCount = Object.values(columns).filter(Boolean).length;

    const htmlContent = `
<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>گزارش آمار و خریداران بازی ${product.titleFa}</title>
  <style>
    @import url('https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/fonts/webfonts/Vazirmatn-font-face.css');
    @page {
      size: A4 landscape;
      margin: 8mm;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      font-family: 'Vazirmatn', 'Tahoma', system-ui, sans-serif;
    }
    body {
      direction: rtl;
      margin: 0;
      padding: 12px;
      color: #0f172a;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.5;
    }
    .top-official-banner {
      background: #fdf4ff;
      border: 1.5px solid #d8b4fe;
      border-right: 6px solid #7c3aed;
      border-radius: 8px;
      padding: 10px 14px;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .top-official-banner .system-title {
      font-size: 13px;
      font-weight: 900;
      color: #581c87;
    }
    .top-official-banner .system-subtitle {
      font-size: 10.5px;
      font-weight: 700;
      color: #7e22ce;
      margin-top: 3px;
    }
    .top-official-banner .banner-notice {
      background: #dc2626;
      color: #ffffff;
      font-weight: 900;
      font-size: 11px;
      padding: 6px 14px;
      border-radius: 6px;
      white-space: nowrap;
      border: 1px solid #b91c1c;
      box-shadow: 0 1px 2px rgba(220, 38, 38, 0.2);
    }
    .header-box {
      border-bottom: 2px solid #7c3aed;
      padding-bottom: 10px;
      margin-bottom: 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .header-title h1 {
      margin: 0;
      font-size: 18px;
      font-weight: 900;
      color: #4c1d95;
    }
    .header-title p {
      margin: 3px 0 0 0;
      font-size: 12px;
      color: #64748b;
    }
    .header-meta {
      text-align: left;
      font-size: 10px;
      color: #475569;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .kpi-card {
      border: 1px solid #e2e8f0;
      background: #faf5ff;
      border-radius: 8px;
      padding: 8px 10px;
      text-align: center;
    }
    .kpi-card .label {
      font-size: 10px;
      color: #6b21a8;
      font-weight: 600;
      margin-bottom: 2px;
    }
    .kpi-card .value {
      font-size: 14px;
      font-weight: 900;
      color: #1e1b4b;
    }
    .section-title {
      font-size: 12px;
      font-weight: 800;
      color: #334155;
      margin: 14px 0 6px 0;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      margin-bottom: 12px;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 5px 6px;
      text-align: right;
    }
    th {
      background-color: #f1f5f9;
      color: #1e293b;
      font-weight: 700;
    }
    tr:nth-child(even) {
      background-color: #f8fafc;
    }
    .addon-tag {
      display: inline-block;
      background: #ede9fe;
      color: #5b21b6;
      border: 1px solid #ddd6fe;
      border-radius: 4px;
      padding: 1px 4px;
      font-size: 9px;
      margin: 1px;
    }
    .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 700;
    }
    .badge-paid {
      background: #dcfce7;
      color: #15803d;
      border: 1px solid #bbf7d0;
    }
    .badge-pending {
      background: #fef9c3;
      color: #854d0e;
      border: 1px solid #fef08a;
    }
    .badge-status {
      background: #e0f2fe;
      color: #075985;
      border: 1px solid #bae6fd;
    }
    .badge-status-dead {
      background: #fee2e2;
      color: #b91c1c;
      border: 1px solid #fecaca;
    }
    .footer {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px dashed #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #94a3b8;
    }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .top-official-banner { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .banner-notice { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      tr { page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <!-- Top Official Header / Banner (کاملاً در دید بالای صفحه) -->
  <div class="top-official-banner">
    <div>
      <div class="system-title">سامانه مدیریت و گزارشگیری اختصاصی اونیتو (Onito Crowdfunding & Store)</div>
      <div class="system-subtitle">صفحه خروجی رسمی PDF جهت بایگانی و عملیات ارسال مرسولات</div>
    </div>
    <div class="banner-notice">
      ⚠️ صرفاً جهت بررسی ناشر است
    </div>
  </div>

  <div class="header-box">
    <div class="header-title">
      <h1>گزارش فروش و خریداران: ${product.titleFa} ${product.titleEn ? `(${product.titleEn})` : ""}</h1>
      <p>ناشر / تولیدکننده: ${product.publisher?.nameFa || salesRow.publisherName || "اختصاصی اونیتو"} | منبع: ${panelTitle}</p>
    </div>
    <div class="header-meta">
      <div><strong>تاریخ صدور:</strong> ${reportDateFa}</div>
      <div><strong>تعداد کل سفارش‌های محاسبه‌شده:</strong> ${formatNumberFa(filteredOrders.length)} سفارش</div>
    </div>
  </div>

  <!-- KPI Summary -->
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="label">تعداد نسخه فروش بازی اصلی</div>
      <div class="value">${formatNumberFa(filteredGameCopies)} نسخه</div>
    </div>
    <div class="kpi-card">
      <div class="label">تعداد کل افزونه‌های فروخته‌شده</div>
      <div class="value">${formatNumberFa(filteredAddonUnits)} عدد</div>
    </div>
    <div class="kpi-card">
      <div class="label">مجموع کل مبلغ فروش</div>
      <div class="value">${formatToman(filteredTotalSales)}</div>
    </div>
    <div class="kpi-card">
      <div class="label">پرداخت‌شده / در انتظار پرداخت</div>
      <div class="value">${formatNumberFa(filteredPaidCopies)} / ${formatNumberFa(filteredPendingCopies)}</div>
    </div>
  </div>

  <!-- Addon Breakdown -->
  ${
    salesRow.addonsBreakdown && salesRow.addonsBreakdown.length > 0
      ? `
    <div class="section-title">📦 آمار تفکیکی فروش افزونه‌ها / Expansion Packs</div>
    <table>
      <thead>
        <tr>
          <th style="width: 40px; text-align: center;">ردیف</th>
          <th>عنوان افزونه</th>
          <th style="text-align: center; width: 120px;">تعداد نسخه‌های فروش‌رفته</th>
          <th style="text-align: left; width: 160px;">مجموع فروش این افزونه (تومان)</th>
        </tr>
      </thead>
      <tbody>
        ${salesRow.addonsBreakdown
          .map(
            (add, idx) => `
          <tr>
            <td style="text-align: center;">${formatNumberFa(idx + 1)}</td>
            <td><strong>${add.titleFa}</strong></td>
            <td style="text-align: center; font-weight: bold; color: #6d28d9;">${formatNumberFa(add.quantity)} عدد</td>
            <td style="text-align: left; font-family: monospace;">${formatToman(add.totalSalesToman)}</td>
          </tr>
        `
          )
          .join("")}
      </tbody>
    </table>
    `
      : ""
  }

  <!-- Customers Table -->
  <div class="section-title">👥 لیست خریداران و مشخصات اقلام ثبت‌شده (${formatNumberFa(filteredOrders.length)} ردیف)</div>
  <table>
    <thead>
      <tr>
        <th style="width: 30px; text-align: center;">#</th>
        ${columns.orderNumber ? `<th style="width: 75px;">شماره سفارش</th>` : ""}
        ${columns.customerName ? `<th>نام خریدار</th>` : ""}
        ${columns.phone ? `<th style="width: 85px;">تلفن</th>` : ""}
        ${columns.provinceCity ? `<th style="width: 90px;">استان / شهر</th>` : ""}
        ${columns.fullAddress ? `<th>آدرس کامل پستی</th>` : ""}
        ${columns.postalCode ? `<th style="width: 75px;">کد پستی</th>` : ""}
        ${columns.gameQuantity ? `<th style="width: 45px; text-align: center;">تعداد بازی</th>` : ""}
        ${columns.addonsList ? `<th>افزونه‌های خریداری‌شده</th>` : ""}
        ${columns.lineTotal ? `<th style="width: 85px; text-align: left;">مبلغ ردیف</th>` : ""}
        ${columns.paymentStatus ? `<th style="width: 75px; text-align: center;">پرداخت</th>` : ""}
        ${columns.orderStatus ? `<th style="width: 75px; text-align: center;">وضعیت</th>` : ""}
        ${columns.createdAt ? `<th style="width: 70px;">تاریخ</th>` : ""}
        ${columns.customerNotes ? `<th>یادداشت مشتری</th>` : ""}
      </tr>
    </thead>
    <tbody>
      ${
        filteredOrders.length === 0
          ? `<tr><td colspan="${activeColCount + 1}" style="text-align: center; padding: 18px; color: #94a3b8;">سفارشی یافت نشد.</td></tr>`
          : filteredOrders
              .map((o, idx) => {
                const addonsStr =
                  o.addons && o.addons.length > 0
                    ? o.addons
                        .map((a) => `<span class="addon-tag">${a.titleFa} (×${formatNumberFa(a.quantity)})</span>`)
                        .join(" ")
                    : "—";

                const isPaid = ["paid", "verified_paid"].includes(o.paymentStatus);

                return `
            <tr>
              <td style="text-align: center;">${formatNumberFa(idx + 1)}</td>
              ${columns.orderNumber ? `<td style="font-family: monospace; font-weight: bold; color: #4338ca;">${o.orderNumber}</td>` : ""}
              ${columns.customerName ? `<td><strong>${o.customerName}</strong></td>` : ""}
              ${columns.phone ? `<td dir="ltr" style="text-align: right; font-family: monospace;">${o.customerPhone || "—"}</td>` : ""}
              ${columns.provinceCity ? `<td>${[o.province, o.city].filter(Boolean).join(" - ") || "—"}</td>` : ""}
              ${columns.fullAddress ? `<td style="font-size: 9.5px;">${o.fullAddress || "—"}</td>` : ""}
              ${columns.postalCode ? `<td dir="ltr" style="text-align: center; font-family: monospace;">${o.postalCode || "—"}</td>` : ""}
              ${columns.gameQuantity ? `<td style="text-align: center; font-weight: bold;">${formatNumberFa(o.quantity)}</td>` : ""}
              ${columns.addonsList ? `<td>${addonsStr}</td>` : ""}
              ${columns.lineTotal ? `<td style="text-align: left; font-family: monospace;">${formatToman(o.lineTotalToman)}</td>` : ""}
              ${columns.paymentStatus ? `<td style="text-align: center;"><span class="badge ${isPaid ? "badge-paid" : "badge-pending"}">${isPaid ? "پرداخت شد" : "در انتظار"}</span></td>` : ""}
              ${columns.orderStatus ? `<td style="text-align: center;"><span class="badge ${["cancelled", "refunded"].includes(o.orderStatus) ? "badge-status-dead" : "badge-status"}">${orderStatusFa[o.orderStatus] ?? o.orderStatus}</span></td>` : ""}
              ${columns.createdAt ? `<td style="font-size: 9px;">${formatDateFa(o.createdAt)}</td>` : ""}
              ${columns.customerNotes ? `<td style="font-size: 9px; color: #475569;">${o.customerNotes || "—"}</td>` : ""}
            </tr>
          `;
              })
              .join("")
      }
    </tbody>
  </table>

  <div class="footer">
    <span>سامانه مدیریت و گزارش‌گیری اختصاصی اونیتو (Onito Crowdfunding & Store)</span>
    <span>صفحه خروجی رسمی PDF جهت بایگانی و عملیات ارسال مرسولات</span>
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 400);
    };
  </script>
</body>
</html>
    `;

    printWin.document.open();
    printWin.document.write(htmlContent);
    printWin.document.close();
  };

  const orderStatusFa: Record<string, string> = {
    pending_payment: "در انتظار پرداخت",
    in_review: "در حال بررسی",
    processing: "در حال پردازش",
    production: "در حال تولید",
    shipped: "ارسال شده",
    delivered: "تحویل شده",
    completed: "تکمیل شده",
    cancelled: "لغو شده",
    refunded: "مرجوع شده",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-in fade-in">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <span>آمار کل و خروجی PDF: {product.titleFa}</span>
                {product.titleEn && (
                  <span className="text-xs font-mono text-slate-400">({product.titleEn})</span>
                )}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                تعداد کل فروش بازی، تفکیک افزونه‌ها و لیست سفارش‌های ثبت‌شده مشتریان
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              disabled={loading || !salesRow}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>دانلود و چاپ PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 hover:bg-slate-200 hover:text-slate-700 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 space-y-3">
              <Spinner className="h-8 w-8 text-purple-600" />
              <span className="text-xs text-slate-500 font-medium">در حال واکشی و استخراج آمار کامل فروش و مشتریان...</span>
            </div>
          ) : error ? (
            <ErrorBox message={error} />
          ) : !salesRow ? (
            <div className="p-8 text-center text-xs text-slate-500">اطلاعاتی یافت نشد.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
                <div><h3 className="font-bold text-slate-900">ساخت برچسب پستی</h3><p className="mt-1 text-xs leading-6 text-slate-600">انتخاب سفارش‌ها، تنظیم کارت و چاپ در صفحه‌ای مستقل</p></div>
                <a href={`/products/${encodeURIComponent(product.id)}/postal-labels`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-700 px-4 text-sm font-bold text-white hover:bg-indigo-800"><Printer size={18} aria-hidden="true" />ساخت برچسب در صفحه جدید</a>
              </div>

              {/* ── Official Notice Banner (بالای صفحه در دید) ── */}
              <div className="rounded-2xl border border-purple-200 bg-purple-50/90 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                <div className="space-y-1">
                  <div className="text-xs font-black text-purple-950 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-purple-600 shrink-0" />
                    <span>سامانه مدیریت و گزارشگیری اختصاصی اونیتو (Onito Crowdfunding & Store)</span>
                  </div>
                  <div className="text-[11px] font-semibold text-purple-800">
                    صفحه خروجی رسمی PDF جهت بایگانی و عملیات ارسال مرسولات
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-700 whitespace-nowrap shadow-xs">
                  <Info className="h-4 w-4 text-rose-600 shrink-0" />
                  <span>صرفاً جهت بررسی ناشر است</span>
                </div>
              </div>

              {/* ── 1. KPI Summary Cards ── */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-purple-100 bg-purple-50/50 p-4">
                  <div className="flex items-center justify-between text-xs text-purple-700 font-bold mb-1">
                    <span>فروش نسخه بازی اصلی</span>
                    <Package className="h-4 w-4 text-purple-600" />
                  </div>
                  <div className="text-xl font-black text-slate-900 font-mono">
                    {formatNumberFa(salesRow.totalQuantity)} <span className="text-xs font-normal text-slate-500">نسخه</span>
                  </div>
                  <div className="text-[11px] text-purple-800/80 mt-1">
                    درآمد: {formatToman(salesRow.salesToman)}
                  </div>
                </div>

                <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4">
                  <div className="flex items-center justify-between text-xs text-violet-700 font-bold mb-1">
                    <span>کل افزونه‌های فروخته‌شده</span>
                    <Puzzle className="h-4 w-4 text-violet-600" />
                  </div>
                  <div className="text-xl font-black text-slate-900 font-mono">
                    {formatNumberFa(salesRow.addonsQuantity)} <span className="text-xs font-normal text-slate-500">عدد</span>
                  </div>
                  <div className="text-[11px] text-violet-800/80 mt-1">
                    درآمد: {formatToman(salesRow.addonsSalesToman)}
                  </div>
                </div>

                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4">
                  <div className="flex items-center justify-between text-xs text-emerald-700 font-bold mb-1">
                    <span>مجموع درآمد فروش کل</span>
                    <ShoppingCart className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="text-xl font-black text-emerald-700 font-mono">
                    {formatToman(salesRow.salesToman + salesRow.addonsSalesToman)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    بازی + تمامی افزونه‌ها
                  </div>
                </div>

                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4">
                  <div className="flex items-center justify-between text-xs text-indigo-700 font-bold mb-1">
                    <span>تعداد کل خریداران</span>
                    <Users className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="text-xl font-black text-slate-900 font-mono">
                    {formatNumberFa(salesRow.customerOrders?.length ?? 0)} <span className="text-xs font-normal text-slate-500">سفارش</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    سفارش‌های دارای پرداخت
                  </div>
                </div>
              </div>

              {/* ── 2. Addons Breakdown ── */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Puzzle className="h-4 w-4 text-purple-600" />
                    <span>آمار تفکیکی فروش افزونه‌ها ({formatNumberFa(salesRow.addonsBreakdown?.length ?? 0)} افزونه مختلف)</span>
                  </h3>
                  <span className="text-xs text-slate-500">
                    مجموع فروش افزونه‌ها: <strong className="text-purple-700 font-bold">{formatToman(salesRow.addonsSalesToman)}</strong>
                  </span>
                </div>

                {!salesRow.addonsBreakdown || salesRow.addonsBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">
                    برای این بازی هنوز فروش افزونه‌ای به ثبت نرسیده است.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {salesRow.addonsBreakdown.map((add, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-purple-100 bg-white p-3 flex items-center justify-between gap-3 shadow-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-xs text-slate-800 block truncate">{add.titleFa}</span>
                          <span className="text-[11px] text-slate-500">درآمد: {formatToman(add.totalSalesToman)}</span>
                        </div>
                        <span className="rounded-lg bg-purple-100 px-2.5 py-1 text-xs font-black text-purple-800 whitespace-nowrap">
                          {formatNumberFa(add.quantity)} نسخه
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ── 3. Export Options Configurator (چک‌باکس‌های فعال/غیرفعال‌سازی ستون‌ها در PDF) ── */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-purple-600" />
                    <span className="text-xs font-bold text-slate-800">
                      تنظیم فیلدهای خروجی و ستون‌های گزارش PDF (فعال / غیرفعال‌سازی)
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => selectAllColumns(true)}
                      className="text-purple-600 hover:underline font-medium"
                    >
                      انتخاب همه
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={selectPostalEssential}
                      className="text-emerald-600 hover:underline font-medium"
                    >
                      فقط مشخصات پستی و ارسال
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => selectAllColumns(false)}
                      className="text-slate-400 hover:underline font-medium"
                    >
                      عدم انتخاب همه
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 pt-1 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.customerName}
                      onChange={() => toggleColumn("customerName")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">نام خریدار</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.phone}
                      onChange={() => toggleColumn("phone")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">تلفن خریدار</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.provinceCity}
                      onChange={() => toggleColumn("provinceCity")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">استان / شهر</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.fullAddress}
                      onChange={() => toggleColumn("fullAddress")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium font-bold text-purple-800">آدرس پستی کامل</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.postalCode}
                      onChange={() => toggleColumn("postalCode")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">کد پستی</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.orderNumber}
                      onChange={() => toggleColumn("orderNumber")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">شماره سفارش</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.gameQuantity}
                      onChange={() => toggleColumn("gameQuantity")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">تعداد نسخه بازی</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.addonsList}
                      onChange={() => toggleColumn("addonsList")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium font-bold text-violet-800">لیست افزونه‌ها</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.lineTotal}
                      onChange={() => toggleColumn("lineTotal")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">مبلغ پرداخت</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.paymentStatus}
                      onChange={() => toggleColumn("paymentStatus")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">وضعیت پرداخت</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.createdAt}
                      onChange={() => toggleColumn("createdAt")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">تاریخ سفارش</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={columns.customerNotes}
                      onChange={() => toggleColumn("customerNotes")}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-slate-700 font-medium">یادداشت مشتری</span>
                  </label>
                </div>
              </div>

              {/* ── 4. Customer Table Live Preview & Search ── */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-purple-600" />
                    <h3 className="text-xs font-bold text-slate-800">
                      پیش‌نمایش جدول خریداران و اقلام ({formatNumberFa(filteredOrders.length)} مورد)
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Order-status filter (وضعیت سفارش) — matches how sales are counted */}
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none"
                    >
                      <option value="all">همه وضعیت‌ها ({formatNumberFa(allOrders.length)})</option>
                      {orderStatusOptions.map(([st, count]) => (
                        <option key={st} value={st}>
                          {orderStatusFa[st] ?? st} ({formatNumberFa(count)})
                        </option>
                      ))}
                    </select>

                    {/* Search */}
                    <div className="relative w-64">
                      <Search className="absolute right-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="جستجو در خریداران، تلفن، آدرس..."
                        className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-8 pl-3 text-xs text-slate-800 outline-none focus:border-purple-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs max-h-80 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5 text-center font-semibold">#</th>
                        {columns.orderNumber && <th className="px-3 py-2.5 text-start font-semibold">سفارش</th>}
                        {columns.customerName && <th className="px-3 py-2.5 text-start font-semibold">خریدار</th>}
                        {columns.phone && <th className="px-3 py-2.5 text-start font-semibold">تماس</th>}
                        {columns.provinceCity && <th className="px-3 py-2.5 text-start font-semibold">شهر / استان</th>}
                        {columns.fullAddress && <th className="px-3 py-2.5 text-start font-semibold">آدرس پستی</th>}
                        {columns.postalCode && <th className="px-3 py-2.5 text-start font-semibold">کد پستی</th>}
                        {columns.gameQuantity && <th className="px-3 py-2.5 text-center font-semibold">تعداد بازی</th>}
                        {columns.addonsList && <th className="px-3 py-2.5 text-start font-semibold">افزودنی‌های همراه</th>}
                        {columns.lineTotal && <th className="px-3 py-2.5 text-start font-semibold">مبلغ</th>}
                        {columns.paymentStatus && <th className="px-3 py-2.5 text-center font-semibold">وضعیت پرداخت</th>}
                        {columns.createdAt && <th className="px-3 py-2.5 text-start font-semibold">تاریخ</th>}
                        {columns.customerNotes && <th className="px-3 py-2.5 text-start font-semibold">یادداشت</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={13} className="py-8 text-center text-slate-400">
                            سفارشی مطابق فیلتر یافت نشد.
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((o, idx) => (
                          <tr key={o.orderId} className="hover:bg-slate-50 transition-colors">
                            <td className="px-3 py-2 text-center text-slate-400">{formatNumberFa(idx + 1)}</td>
                            {columns.orderNumber && (
                              <td className="px-3 py-2 font-mono font-bold text-purple-700">{o.orderNumber}</td>
                            )}
                            {columns.customerName && (
                              <td className="px-3 py-2 font-semibold text-slate-900">{o.customerName}</td>
                            )}
                            {columns.phone && (
                              <td dir="ltr" className="px-3 py-2 font-mono text-slate-600 text-right">
                                {o.customerPhone || "—"}
                              </td>
                            )}
                            {columns.provinceCity && (
                              <td className="px-3 py-2 text-slate-600">
                                {[o.province, o.city].filter(Boolean).join(" - ") || "—"}
                              </td>
                            )}
                            {columns.fullAddress && (
                              <td className="max-w-xs truncate px-3 py-2 text-[11px] text-slate-700" title={o.fullAddress || ""}>
                                {o.fullAddress || "—"}
                              </td>
                            )}
                            {columns.postalCode && (
                              <td dir="ltr" className="px-3 py-2 font-mono text-slate-600 text-right">
                                {o.postalCode || "—"}
                              </td>
                            )}
                            {columns.gameQuantity && (
                              <td className="px-3 py-2 text-center font-black text-slate-800">
                                {formatNumberFa(o.quantity)}
                              </td>
                            )}
                            {columns.addonsList && (
                              <td className="px-3 py-2">
                                {o.addons && o.addons.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {o.addons.map((a, aIdx) => (
                                      <span
                                        key={aIdx}
                                        className="inline-flex items-center gap-1 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 border border-violet-100"
                                      >
                                        <Puzzle className="h-2.5 w-2.5 text-violet-500" />
                                        {a.titleFa} (×{formatNumberFa(a.quantity)})
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                            )}
                            {columns.lineTotal && (
                              <td className="px-3 py-2 font-mono font-bold text-slate-900">
                                {formatToman(o.lineTotalToman)}
                              </td>
                            )}
                            {columns.paymentStatus && (
                              <td className="px-3 py-2 text-center">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    ["paid", "verified_paid"].includes(o.paymentStatus)
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-amber-100 text-amber-800"
                                  }`}
                                >
                                  {["paid", "verified_paid"].includes(o.paymentStatus) ? "پرداخت شده" : "در انتظار"}
                                </span>
                              </td>
                            )}
                            {columns.createdAt && (
                              <td className="px-3 py-2 text-slate-500 text-[11px] whitespace-nowrap">
                                {formatDateFa(o.createdAt)}
                              </td>
                            )}
                            {columns.customerNotes && (
                              <td className="px-3 py-2 text-slate-500 text-[11px] max-w-xs truncate" title={o.customerNotes || ""}>
                                {o.customerNotes || "—"}
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/80 px-6 py-3.5">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Info className="h-4 w-4 text-purple-600" />
            <span>خروجی PDF دارای سربرگ رسمی، جدول تفکیک افزونه‌ها و جدول خریداران به فرمت استاندارد A4 Landscape است.</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              بستن پنجره
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={loading || !salesRow || filteredOrders.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:from-emerald-500 hover:to-teal-500 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>خروجی اکسل (CSV)</span>
            </button>

            <button
              type="button"
              onClick={handlePrintPdf}
              disabled={loading || !salesRow}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:from-purple-500 hover:to-indigo-500 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>چاپ و ذخیره به عنوان PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
