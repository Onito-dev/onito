"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  LayoutGrid,
  Minus,
  Package,
  Printer,
  Puzzle,
  Search,
  Shuffle,
  Trash2,
} from "lucide-react";
import DatePicker from "react-multi-date-picker";
import DateObject from "react-date-object";
import persian from "react-date-object/calendars/persian";
import gregorian from "react-date-object/calendars/gregorian";
import persian_fa from "react-date-object/locales/persian_fa";
import type { Paginated } from "@onito/api-client";
import type {
  Product,
  ProductInstallmentReport,
  ProductInstallmentReportRow,
} from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatDateFa, formatNumberFa } from "@/lib/format";
import { Spinner, ErrorBox, EmptyState } from "@/components/ui";

type Report = ProductInstallmentReport;
type Row = ProductInstallmentReportRow;

/** Extra (optional) columns toggled on demand. */
const EXTRA_COLUMNS = [
  { key: "address", label: "آدرس" },
  { key: "phone", label: "تلفن" },
  { key: "addons", label: "افزونه‌ها" },
  { key: "date", label: "تاریخ سفارش" },
  { key: "plan", label: "طرح اقساط" },
  { key: "remaining", label: "باقی‌مانده" },
  { key: "notes", label: "یادداشت" },
] as const;
type ExtraKey = (typeof EXTRA_COLUMNS)[number]["key"];

/** Payment-status segments of the list. */
type StatusFilter = "all" | "active" | "overdue" | "settled";
const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "همه" },
  { key: "active", label: "در حال پرداخت" },
  { key: "overdue", label: "دارای معوق" },
  { key: "settled", label: "تسویه‌شده" },
];

/** Sort keys for the buyer ledger. */
type SortKey = "newest" | "oldest" | "debt" | "due";
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "newest", label: "جدیدترین سفارش" },
  { key: "oldest", label: "قدیمی‌ترین سفارش" },
  { key: "debt", label: "بیشترین بدهی" },
  { key: "due", label: "نزدیک‌ترین سررسید" },
];

/** Persian label for a single installment stage status. */
function stageStatusFa(status: string): string {
  switch (status) {
    case "paid":
      return "پرداخت‌شده";
    case "under_review":
    case "pending_review":
      return "در انتظار بررسی";
    case "overdue":
      return "معوق";
    case "rejected":
      return "رد شده";
    default:
      return "پرداخت‌نشده";
  }
}

function isRowOverdue(r: Row): boolean {
  return r.stages.some((s) => s.status === "overdue");
}

/**
 * Tehran is a fixed UTC+03:30 (no DST since 2022). A schedule the publisher
 * typed in the Shamsi calendar is anchored on that local day, so a pick must be
 * converted to the instant of 00:00 Tehran rather than to the browser's zone.
 */
const TEHRAN_OFFSET_MS = (3 * 60 + 30) * 60_000;

/** A Shamsi pick → the ISO instant of 00:00 Tehran on the chosen day. */
function pickToTehranIso(pick: DateObject): string {
  const g = new DateObject(pick).convert(gregorian);
  const utc = Date.UTC(g.year, g.month.number - 1, g.day);
  return new Date(utc - TEHRAN_OFFSET_MS).toISOString();
}

/** A stored ISO instant → a Shamsi DateObject for the picker (Tehran day). */
function tehranIsoToPick(iso: string): DateObject {
  const shifted = new Date(new Date(iso).getTime() + TEHRAN_OFFSET_MS);
  return new DateObject({
    calendar: gregorian,
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }).convert(persian, persian_fa);
}

export default function InstallmentsPage() {
  const { api } = useAuth();

  // ── product picker ────────────────────────────────────────────────
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsReloadKey, setProductsReloadKey] = useState(0);
  const [productSearch, setProductSearch] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [productId, setProductId] = useState<string | null>(null);

  // ── report ────────────────────────────────────────────────────────
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── view options ──────────────────────────────────────────────────
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("newest");
  const [extras, setExtras] = useState<Set<ExtraKey>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // ── schedule management ───────────────────────────────────────────
  const [scheduleStart, setScheduleStart] = useState<DateObject | null>(null);
  const [intervalMonths, setIntervalMonths] = useState(1);
  const [shiftDays, setShiftDays] = useState(14);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleMsg, setScheduleMsg] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const product = useMemo(
    () => products.find((p) => p.id === productId) ?? null,
    [products, productId]
  );

  // Load own products once (server scopes to this publisher).
  useEffect(() => {
    let cancelled = false;
    setProductsLoading(true);
    api.products
      .list({ pageSize: 200 })
      .then((res) => {
        if (cancelled) return;
        const paginated = res as unknown as Paginated<Product>;
        setProducts(paginated.data ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت محصولات");
      })
      .finally(() => {
        if (!cancelled) setProductsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, productsReloadKey]);

  // Seed the schedule controls from the picked product.
  useEffect(() => {
    if (!product) {
      setScheduleStart(null);
      setIntervalMonths(1);
      return;
    }
    setScheduleStart(
      product.installmentStartAt ? tehranIsoToPick(product.installmentStartAt) : null
    );
    setIntervalMonths(product.installmentIntervalMonths ?? 1);
  }, [product]);

  // A fresh product clears any leftover status message.
  useEffect(() => {
    setScheduleMsg(null);
  }, [productId]);

  // Load report when a product is picked (and after any schedule change).
  useEffect(() => {
    if (!productId) {
      setReport(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setExpanded(new Set());
    api.reports
      .productInstallments({ productId })
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت گزارش اقساط");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, productId, reloadKey]);

  const filteredRows: Row[] = useMemo(() => {
    if (!report) return [];
    let rows = [...report.rows];
    const q = search.trim();
    if (q) {
      rows = rows.filter(
        (r) =>
          r.customerName.includes(q) ||
          (r.customerPhone ?? "").includes(q) ||
          r.orderNumber.includes(q)
      );
    }
    if (statusFilter === "active") {
      rows = rows.filter((r) => r.remainingToman > 0);
    } else if (statusFilter === "overdue") {
      rows = rows.filter(isRowOverdue);
    } else if (statusFilter === "settled") {
      rows = rows.filter((r) => r.remainingToman === 0);
    }

    const nearestDue = (r: Row): number => {
      const dues = r.stages
        .filter((s) => s.status !== "paid" && s.dueAt)
        .map((s) => new Date(s.dueAt as string).getTime());
      return dues.length ? Math.min(...dues) : Number.POSITIVE_INFINITY;
    };

    switch (sortKey) {
      case "oldest":
        rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        break;
      case "debt":
        rows.sort((a, b) => b.remainingToman - a.remainingToman);
        break;
      case "due":
        rows.sort((a, b) => nearestDue(a) - nearestDue(b));
        break;
      default:
        rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return rows;
  }, [report, search, statusFilter, sortKey]);

  // Overdue aggregates for the KPI bar (computed on the filtered view).
  const overdue = useMemo(() => {
    let count = 0;
    let toman = 0;
    for (const r of filteredRows) {
      for (const s of r.stages) {
        if (s.status === "overdue") {
          count += 1;
          toman += s.amountToman;
        }
      }
    }
    return { count, toman };
  }, [filteredRows]);

  function toggleExtra(key: ExtraKey) {
    setExtras((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ── schedule actions ──────────────────────────────────────────────
  /** Persist the product's start date + spacing and re-anchor unpaid installments. */
  async function saveSchedule() {
    if (!productId || !scheduleStart) return;
    setScheduleBusy(true);
    setScheduleMsg(null);
    try {
      const res = await api.installments.setProductSchedule({
        productId,
        startAt: pickToTehranIso(scheduleStart),
        intervalMonths,
      });
      setScheduleMsg({
        tone: "ok",
        text:
          res.updatedInstallments > 0
            ? `ثبت شد — ${formatNumberFa(res.updatedInstallments)} قسط در ${formatNumberFa(
                res.affectedOrders
              )} سفارش بر اساس تاریخ شروع بازچینی شد.`
            : "ثبت شد — قسط پرداخت‌نشده‌ای برای بازچینی پیدا نشد.",
      });
      setReloadKey((k) => k + 1);
      setProductsReloadKey((k) => k + 1);
    } catch (err) {
      setScheduleMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "خطا در ثبت زمان‌بندی اقساط",
      });
    } finally {
      setScheduleBusy(false);
    }
  }

  /** Clear the product's start date (existing schedules are left untouched). */
  async function clearSchedule() {
    if (!productId) return;
    setScheduleBusy(true);
    setScheduleMsg(null);
    try {
      await api.installments.setProductSchedule({ productId, startAt: null });
      setScheduleStart(null);
      setProductsReloadKey((k) => k + 1);
      setScheduleMsg({
        tone: "ok",
        text: "تاریخ شروع حذف شد؛ سفارش‌های جدید به روال پیش‌فرض برمی‌گردند و اقساط فعلی دست‌نخورده ماندند.",
      });
    } catch (err) {
      setScheduleMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "خطا در حذف تاریخ شروع",
      });
    } finally {
      setScheduleBusy(false);
    }
  }

  /** Shift every unpaid installment of the product by ±N days. */
  async function applyShift(days: number) {
    if (!productId || !days) return;
    setScheduleBusy(true);
    setScheduleMsg(null);
    try {
      const res = await api.installments.shiftProduct({ productId, days });
      setScheduleMsg({
        tone: "ok",
        text:
          res.updatedInstallments > 0
            ? `${formatNumberFa(Math.abs(days))} روز ${
                days > 0 ? "به تعویق افتاد" : "جلو افتاد"
              } — ${formatNumberFa(res.updatedInstallments)} قسط در ${formatNumberFa(
                res.affectedOrders
              )} سفارش جابجا شد.`
            : "قسط پرداخت‌نشده‌ای برای جابجایی پیدا نشد.",
      });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setScheduleMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "خطا در جابجایی اقساط",
      });
    } finally {
      setScheduleBusy(false);
    }
  }

  const has = (key: ExtraKey) => extras.has(key);
  const gridTemplate =
    "minmax(160px,1.2fr) 90px 110px 90px 110px minmax(220px,2fr)";

  // ── Excel (CSV) export of the current filtered view ───────────────
  function exportExcel() {
    const esc = (v: string | number | null | undefined) =>
      `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = [
      "ردیف",
      "شماره سفارش",
      "نام خریدار",
      "تلفن",
      "استان",
      "شهر",
      "آدرس پستی",
      "کد پستی",
      "تعداد",
      "قیمت",
      "تخفیف",
      "قیمت نهایی",
      "نوع خرید",
      "پرداختی",
      "باقی‌مانده",
      "طرح اقساط",
      "تعداد اقساط",
      "اقساط پرداخت‌شده",
      "جزئیات اقساط",
      "تاریخ سفارش",
      "یادداشت مشتری",
    ];
    const rows = filteredRows.map((r, idx) => {
      const stageDetails =
        r.paymentMode === "cash"
          ? "نقدی — بدون قسط"
          : r.stages
              .map(
                (s) =>
                  `قسط ${formatNumberFa(s.installmentNumber)}: ${stageStatusFa(s.status)}` +
                  (s.status === "paid" && s.paidAt
                    ? ` (${formatDateFa(s.paidAt)})`
                    : s.dueAt
                      ? ` (سررسید ${formatDateFa(s.dueAt)})`
                      : "")
              )
              .join(" | ");
      return [
        idx + 1,
        r.orderNumber,
        r.customerName,
        r.customerPhone ?? "",
        r.province ?? "",
        r.city ?? "",
        r.fullAddress ?? "",
        r.postalCode ?? "",
        r.quantity,
        r.grossToman,
        r.discountToman,
        r.finalToman,
        r.paymentMode === "cash" ? "نقدی" : "اقساطی",
        r.paidToman,
        r.remainingToman,
        r.installmentPlanTitle ?? "",
        r.installmentCount,
        `${r.paidInstallmentCount} از ${r.installmentCount}`,
        stageDetails,
        formatDateFa(r.createdAt),
        r.customerNotes ?? "",
      ]
        .map(esc)
        .join(",");
    });
    // BOM keeps Persian readable in Excel.
    const csv = "\uFEFF" + [head.map(esc).join(","), ...rows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `installments-${(product?.titleFa ?? "report").replace(/\s+/g, "-")}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ── PDF export via the browser print dialog (A4 landscape, RTL) ───
  function exportPdf() {
    const printWin = window.open("", "_blank");
    if (!printWin) {
      alert("لطفاً اجازه باز شدن پاپ‌آپ (Pop-up) مرورگر را صادر نمایید تا خروجی PDF باز شود.");
      return;
    }
    const reportDateFa = new Intl.DateTimeFormat("fa-IR", {
      dateStyle: "full",
      timeStyle: "short",
    }).format(new Date());

    const fmt = (n: number) => new Intl.NumberFormat("fa-IR").format(n ?? 0);
    const money = (n: number) => `${fmt(n)} تومان`;

    const stageChip = (s: Row["stages"][number]) => {
      const title =
        (s.status === "paid"
          ? `پرداخت‌شده — ${formatDateFa(s.paidAt)}`
          : `سررسید: ${formatDateFa(s.dueAt)}`) + ` — ${money(s.amountToman)}`;
      const cls =
        s.status === "paid"
          ? "chip chip-paid"
          : s.status === "overdue"
            ? "chip chip-overdue"
            : s.status === "under_review" || s.status === "pending_review"
              ? "chip chip-review"
              : "chip";
      return `<span class="${cls}" title="${title}">${fmt(s.installmentNumber)}</span>`;
    };

    const totalsGross = filteredRows.reduce((s, r) => s + r.grossToman, 0);
    const totalsDiscount = filteredRows.reduce((s, r) => s + r.discountToman, 0);
    const totalsFinal = filteredRows.reduce((s, r) => s + r.finalToman, 0);
    const totalsPaid = filteredRows.reduce((s, r) => s + r.paidToman, 0);
    const totalsRemaining = filteredRows.reduce((s, r) => s + r.remainingToman, 0);

    const bodyRows = filteredRows
      .map(
        (r, idx) => `
      <tr>
        <td style="text-align:center;">${fmt(idx + 1)}</td>
        <td><strong>${r.customerName}</strong>${
          r.customerPhone
            ? `<div class="sub" dir="ltr">${r.customerPhone}</div>`
            : ""
        }${
          has("address") && (r.city || r.province || r.fullAddress)
            ? `<div class="sub">${[r.province, r.city].filter(Boolean).join("، ")}${
                r.fullAddress ? ` — ${r.fullAddress}` : ""
              }</div>`
            : ""
        }</td>
        <td style="font-family:monospace;direction:ltr;text-align:right;">${r.orderNumber}</td>
        <td style="text-align:center;">${fmt(r.quantity)}</td>
        <td style="text-align:left;">${money(r.finalToman)}${
          r.discountToman > 0
            ? `<div class="sub" style="color:#b45309;">تخفیف: ${money(r.discountToman)}</div>`
            : ""
        }${
          has("plan") && r.installmentPlanTitle
            ? `<div class="sub">${r.installmentPlanTitle}</div>`
            : ""
        }</td>
        <td style="text-align:left;color:#047857;">${money(r.paidToman)}</td>
        <td style="text-align:left;color:#be123c;">${money(r.remainingToman)}</td>
        <td>
          ${
            r.paymentMode === "cash"
              ? `<div class="chips"><span class="chip chip-paid">نقدی</span></div><div class="sub" style="text-align:center;">بدون قسط</div>`
              : `<div class="chips">${r.stages.map(stageChip).join("")}</div><div class="sub" style="text-align:center;">${fmt(
                  r.paidInstallmentCount
                )} از ${fmt(r.installmentCount)} قسط</div>`
          }
        </td>
        <td style="font-size:9px;">${formatDateFa(r.createdAt)}</td>
      </tr>`
      )
      .join("");

    const htmlContent = `
<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>گزارش اقساط ${product?.titleFa ?? ""}</title>
  <style>
    @import url('https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/fonts/webfonts/Vazirmatn-font-face.css');
    @page { size: A4 landscape; margin: 8mm; }
    *, *::before, *::after { box-sizing: border-box; font-family: 'Vazirmatn', 'Tahoma', system-ui, sans-serif; }
    body { direction: rtl; margin: 0; padding: 12px; color: #0f172a; background: #fff; font-size: 11px; line-height: 1.5; }
    .top-official-banner {
      background: #f0f9ff; border: 1.5px solid #7dd3fc; border-right: 6px solid #0284c7;
      border-radius: 8px; padding: 10px 14px; margin-bottom: 12px;
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
    }
    .top-official-banner .system-title { font-size: 13px; font-weight: 900; color: #0c4a6e; }
    .top-official-banner .system-subtitle { font-size: 10.5px; font-weight: 700; color: #0369a1; margin-top: 3px; }
    .top-official-banner .banner-notice {
      background: #dc2626; color: #fff; font-weight: 900; font-size: 11px;
      padding: 6px 14px; border-radius: 6px; white-space: nowrap;
    }
    .header-box { border-bottom: 2px solid #0284c7; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
    .header-title h1 { margin: 0; font-size: 18px; font-weight: 900; color: #075985; }
    .header-title p { margin: 3px 0 0 0; font-size: 12px; color: #64748b; }
    .header-meta { text-align: left; font-size: 10px; color: #475569; }
    .kpi-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 14px; }
    .kpi-card { border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 8px; padding: 8px 10px; text-align: center; }
    .kpi-card .label { font-size: 10px; color: #475569; font-weight: 600; margin-bottom: 2px; }
    .kpi-card .value { font-size: 13px; font-weight: 900; color: #0f172a; }
    .kpi-card.rose .value { color: #be123c; }
    .kpi-card.green .value { color: #047857; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: right; }
    th { background-color: #f1f5f9; color: #1e293b; font-weight: 700; }
    tr:nth-child(even) { background-color: #f8fafc; }
    .sub { font-size: 8.5px; color: #64748b; margin-top: 1px; }
    .chips { display: flex; flex-wrap: wrap; gap: 2px; justify-content: center; }
    .chip {
      display: inline-block; min-width: 14px; text-align: center; font-weight: 800;
      border: 1px solid #94a3b8; border-radius: 4px; padding: 0 3px; font-size: 9px; color: #475569; background: #fff;
    }
    .chip-paid { background: #10b981; border-color: #059669; color: #fff; }
    .chip-overdue { border-color: #fb7185; color: #be123c; }
    .chip-review { border-color: #38bdf8; color: #0369a1; }
    .footer { margin-top: 18px; padding-top: 8px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; font-size: 9px; color: #94a3b8; }
    .totals td { background: #f1f5f9; font-weight: 800; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { page-break-inside: avoid; } }
  </style>
</head>
<body>
  <div class="top-official-banner">
    <div>
      <div class="system-title">سامانه مدیریت و گزارشگیری اختصاصی اونیتو (Onito Crowdfunding &amp; Store)</div>
      <div class="system-subtitle">گزارش اقساط خریداران — خروجی رسمی PDF جهت بایگانی و پیگیری وصول مطالبات</div>
    </div>
    <div class="banner-notice">⚠️ صرفاً جهت بررسی ناشر است</div>
  </div>

  <div class="header-box">
    <div class="header-title">
      <h1>گزارش اقساط: ${product?.titleFa ?? "—"}</h1>
      <p>${report ? `ناشر: ${report.product.publisherName ?? "اختصاصی اونیتو"} |` : ""} منبع: پنل اختصاصی ناشران اونیتو</p>
    </div>
    <div class="header-meta">
      <div><strong>تاریخ صدور:</strong> ${reportDateFa}</div>
      <div><strong>تعداد ردیف‌ها:</strong> ${fmt(filteredRows.length)} خریدار</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card"><div class="label">خریداران</div><div class="value">${fmt(filteredRows.length)}</div></div>
    <div class="kpi-card"><div class="label">قیمت نهایی کل</div><div class="value">${money(totalsFinal)}</div></div>
    <div class="kpi-card green"><div class="label">وصول‌شده (اقساط + نقدی)</div><div class="value">${money(totalsPaid)}</div></div>
    <div class="kpi-card"><div class="label">نقدی (بدون قسط)</div><div class="value">${fmt(
      filteredRows.filter((r) => r.paymentMode === "cash").length
    )} خریدار — ${money(
      filteredRows.filter((r) => r.paymentMode === "cash").reduce((s, r) => s + r.paidToman, 0)
    )}</div></div>
    <div class="kpi-card rose"><div class="label">باقی‌مانده</div><div class="value">${money(totalsRemaining)}</div></div>
    <div class="kpi-card rose"><div class="label">اقساط معوق</div><div class="value">${fmt(overdue.count)} قسط — ${money(overdue.toman)}</div></div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:30px;text-align:center;">#</th>
        <th>خریدار</th>
        <th style="width:80px;">سفارش</th>
        <th style="width:40px;text-align:center;">تعداد</th>
        <th style="width:95px;text-align:left;">قیمت نهایی</th>
        <th style="width:95px;text-align:left;">پرداختی</th>
        <th style="width:95px;text-align:left;">باقی‌مانده</th>
        <th style="min-width:150px;">زمان‌بندی اقساط</th>
        <th style="width:70px;">تاریخ</th>
      </tr>
    </thead>
    <tbody>
      ${
        filteredRows.length === 0
          ? `<tr><td colspan="9" style="text-align:center;padding:18px;color:#94a3b8;">خریداری مطابق فیلتر یافت نشد.</td></tr>`
          : bodyRows
      }
      <tr class="totals">
        <td colspan="3">جمع کل (${fmt(filteredRows.length)} خریدار)</td>
        <td style="text-align:center;">${fmt(filteredRows.reduce((s, r) => s + r.quantity, 0))}</td>
        <td style="text-align:left;">${money(totalsGross - totalsDiscount)}</td>
        <td style="text-align:left;color:#047857;">${money(totalsPaid)}</td>
        <td style="text-align:left;color:#be123c;">${money(totalsRemaining)}</td>
        <td style="text-align:center;">${fmt(
          filteredRows.reduce((s, r) => s + r.paidInstallmentCount, 0)
        )} از ${fmt(filteredRows.reduce((s, r) => s + r.installmentCount, 0))} قسط</td>
        <td></td>
      </tr>
    </tbody>
  </table>

  <div class="footer">
    <span>سامانه مدیریت و گزارش‌گیری اختصاصی ناشران اونیتو</span>
    <span>سبز: پرداخت‌شده | آبی: در انتظار بررسی | قرمز: معوق | خاکستری: پرداخت‌نشده | «نقدی»: خرید بدون قسط</span>
  </div>

  <script>
    window.onload = function() { setTimeout(function() { window.print(); }, 400); };
  </script>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(htmlContent);
    printWin.document.close();
  }

  return (
    <div className="mx-auto max-w-[1400px]">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">اقساط</h1>
        <p className="mt-1 text-xs text-slate-500">
          یکی از بازی‌های خود را انتخاب کنید تا لیست همهٔ خریداران و وضعیت اقساطشان را ببینید —
          با کلیک روی هر ردیف، زمان‌بندی کامل اقساط باز می‌شود؛ خروجی اکسل و PDF هم از همین صفحه
          در دسترس است
        </p>
      </header>

      {/* Product picker */}
      <div className="relative mb-4">
        <button
          type="button"
          onClick={() => setPickerOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-sky-200 bg-white px-4 py-3 text-start shadow-sm transition-colors hover:border-sky-400"
        >
          <span className="flex items-center gap-3">
            {product?.coverUrl ? (
              <img src={product.coverUrl} alt="" className="h-9 w-9 rounded-lg object-cover" />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-500">
                <Package className="h-4 w-4" />
              </span>
            )}
            <span>
              <span className="block text-sm font-bold text-slate-900">
                {product ? product.titleFa : "انتخاب بازی…"}
              </span>
              <span className="block text-[11px] text-slate-400">
                {product
                  ? `${formatToman(product.priceToman)} — برای تغییر کلیک کنید`
                  : "از فهرست محصولات خود یکی را انتخاب کنید"}
              </span>
            </span>
          </span>
          {pickerOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {pickerOpen ? (
          <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
            <div className="sticky top-0 bg-white pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  autoFocus
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="جستجوی بازی…"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none focus:border-sky-500"
                />
              </div>
            </div>
            {productsLoading ? (
              <div className="flex justify-center py-6">
                <Spinner className="h-6 w-6" />
              </div>
            ) : (
              products
                .filter((p) => p.titleFa.includes(productSearch.trim()))
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setProductId(p.id);
                      setPickerOpen(false);
                      setProductSearch("");
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors hover:bg-sky-50 ${
                      p.id === productId ? "bg-sky-50" : ""
                    }`}
                  >
                    {p.coverUrl ? (
                      <img src={p.coverUrl} alt="" className="h-8 w-8 rounded-md object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-slate-400">
                        <Package className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <span className="flex-1 truncate text-sm text-slate-800">{p.titleFa}</span>
                    <span className="text-xs tabular-nums text-slate-400">
                      {formatToman(p.priceToman)}
                    </span>
                  </button>
                ))
            )}
          </div>
        ) : null}
      </div>

      {error ? <ErrorBox message={error} /> : null}

      {productId && product ? (
        <section className="mb-4 rounded-xl border border-sky-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-start gap-2">
            <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">مدیریت زمان‌بندی اقساط</h2>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                تاریخ شروع اقساط این بازی را تعیین کنید تا سررسید همهٔ اقساط (به‌جز پیش‌پرداخت)
                از همان تاریخ و بر مبنای تقویم شمسی بازچینی شود؛ یا همهٔ اقساط پرداخت‌نشده را با
                حفظ فاصله، چند روز جابجا کنید. اقساط پرداخت‌شده و پیش‌پرداخت هیچ‌گاه تغییر نمی‌کنند.
              </p>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            {/* start date + spacing */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <CalendarDays className="h-3.5 w-3.5 text-sky-500" />
                تاریخ شروع اقساط (شمسی)
              </label>
              <DatePicker
                value={scheduleStart}
                onChange={(d) => setScheduleStart(d)}
                calendar={persian}
                locale={persian_fa}
                format="YYYY/MM/DD"
                calendarPosition="bottom-start"
                editable
                inputClass="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500"
                placeholder="مثلاً ۱۴۰۴/۰۶/۱۰"
              />

              <div className="mt-2 flex items-center gap-2">
                <label className="text-xs text-slate-600">فاصله اقساط:</label>
                <select
                  value={intervalMonths}
                  onChange={(e) => setIntervalMonths(Number(e.target.value))}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-sky-500"
                >
                  {[1, 2, 3, 4, 5, 6].map((m) => (
                    <option key={m} value={m}>
                      هر {formatNumberFa(m)} ماه شمسی
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={saveSchedule}
                  disabled={scheduleBusy || !scheduleStart}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {scheduleBusy ? <Spinner className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                  ثبت و بازچینی اقساط
                </button>
                <button
                  type="button"
                  onClick={clearSchedule}
                  disabled={scheduleBusy || !product.installmentStartAt}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  حذف تاریخ شروع
                </button>
              </div>
            </div>

            {/* bulk shift */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Shuffle className="h-3.5 w-3.5 text-amber-500" />
                جابجایی اقساط پرداخت‌نشده (روز)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={shiftDays}
                  onChange={(e) => setShiftDays(Number(e.target.value))}
                  className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-800 outline-none focus:border-sky-500"
                />
                <span className="text-xs text-slate-500">روز</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[7, 14, 30, -7, -14].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setShiftDays(d)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-bold tabular-nums transition-colors ${
                      shiftDays === d
                        ? "border-sky-400 bg-sky-50 text-sky-700"
                        : "border-slate-300 bg-white text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    {d > 0 ? `+${formatNumberFa(d)}` : `−${formatNumberFa(Math.abs(d))}`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => applyShift(shiftDays)}
                disabled={scheduleBusy || !shiftDays}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {scheduleBusy ? <Spinner className="h-3.5 w-3.5" /> : <Shuffle className="h-3.5 w-3.5" />}
                اعمال جابجایی
              </button>
              <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
                عدد مثبت = تعویق (به عقب)، منفی = جلو افتادن. فاصله بین اقساط ثابت می‌ماند و
                اقساط پرداخت‌شده جابجا نمی‌شوند.
              </p>
            </div>

            {/* current setting */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <div className="mb-1.5 text-xs font-bold text-slate-700">وضعیت فعلی این بازی</div>
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">تاریخ شروع ثبت‌شده</dt>
                  <dd className="font-bold text-slate-800">
                    {product.installmentStartAt ? (
                      formatDateFa(product.installmentStartAt)
                    ) : (
                      <span className="text-slate-400">پیش‌فرض (۳۰ روزه)</span>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">فاصله اقساط</dt>
                  <dd className="font-bold text-slate-800">
                    هر {formatNumberFa(product.installmentIntervalMonths ?? 1)} ماه شمسی
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">تعداد خریداران</dt>
                  <dd className="font-bold tabular-nums text-slate-800">
                    {formatNumberFa(report?.totals.buyers ?? 0)}
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
                اولین قسط هر سفارش روی بیشترین مقدار بین «تاریخ شروع» و «تاریخ سفارش + یک ماه»
                تنظیم می‌شود.
              </p>
            </div>
          </div>

          {scheduleMsg ? (
            <div
              className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
                scheduleMsg.tone === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {scheduleMsg.text}
            </div>
          ) : null}
        </section>
      ) : null}

      {!productId ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-16 text-center">
          <CalendarClock className="h-10 w-10 text-slate-300" />
          <div className="text-sm font-bold text-slate-600">هنوز بازی انتخاب نشده</div>
          <p className="max-w-sm text-xs text-slate-400">
            برای دیدن لیست خریداران و اقساط، ابتدا یکی از بازی‌های خود را انتخاب کنید.
          </p>
        </div>
      ) : loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : report ? (
        <>
          {/* Totals bar */}
          <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3 lg:grid-cols-8">
            <TotalCell label="خریداران" value={formatNumberFa(report.totals.buyers)} />
            <TotalCell label="قیمت نهایی کل" value={formatToman(report.totals.finalToman)} tone="slate" />
            <TotalCell label="تخفیف کل" value={formatToman(report.totals.discountToman)} tone="amber" />
            <TotalCell
              label="وصول‌شده (اقساط + نقدی)"
              value={formatToman(report.totals.paidToman)}
              tone="green"
            />
            <TotalCell
              label="نقدی (بدون قسط)"
              value={`${formatNumberFa(report.totals.cashBuyers)} خریدار — ${formatToman(
                report.totals.cashPaidToman
              )}`}
              tone="green"
            />
            <TotalCell label="باقی‌مانده" value={formatToman(report.totals.remainingToman)} tone="rose" />
            <TotalCell
              label="اقساط پرداخت‌شده"
              value={`${formatNumberFa(report.totals.stagesPaid)} از ${formatNumberFa(report.totals.stagesTotal)}`}
              tone="green"
            />
            <TotalCell
              label="معوق (سررسید گذشته)"
              value={`${formatNumberFa(overdue.count)} قسط — ${formatToman(overdue.toman)}`}
              tone="rose"
            />
          </div>

          {/* Toolbar: search / status / sort / optional columns / exports */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی نام، تلفن یا شماره سفارش…"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none focus:border-sky-500"
              />
            </div>

            {/* Status segments */}
            <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white text-xs">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  className={`px-3 py-2 font-medium transition-colors ${
                    statusFilter === f.key
                      ? f.key === "overdue"
                        ? "bg-rose-50 text-rose-700"
                        : "bg-sky-50 text-sky-700"
                      : "text-slate-500 hover:bg-slate-50"
                  }`}
                >
                  {f.key === "overdue" ? (
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {f.label}
                    </span>
                  ) : (
                    f.label
                  )}
                </button>
              ))}
            </div>

            {/* Sort */}
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 outline-none focus:border-sky-500"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>

            {/* Optional columns dropdown */}
            <div className="relative">
              <details className="group">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-50">
                  <LayoutGrid className="h-4 w-4" />
                  ستون‌های اختیاری
                  {extras.size > 0 ? (
                    <span className="rounded-full bg-sky-100 px-1.5 text-[10px] font-bold text-sky-700">
                      {formatNumberFa(extras.size)}
                    </span>
                  ) : null}
                </summary>
                <div className="absolute end-0 top-full z-20 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  {EXTRA_COLUMNS.map((c) => (
                    <label
                      key={c.key}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={has(c.key)}
                        onChange={() => toggleExtra(c.key)}
                        className="h-4 w-4 accent-sky-600"
                      />
                      {c.label}
                    </label>
                  ))}
                </div>
              </details>
            </div>

            {/* Exports */}
            <div className="ms-auto flex items-center gap-2">
              <button
                type="button"
                onClick={exportExcel}
                disabled={filteredRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileSpreadsheet className="h-4 w-4" />
                خروجی اکسل
              </button>
              <button
                type="button"
                onClick={exportPdf}
                disabled={filteredRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Printer className="h-4 w-4" />
                خروجی PDF
              </button>
            </div>
          </div>

          {/* Spreadsheet */}
          {filteredRows.length === 0 ? (
            <EmptyState
              title="خریداری یافت نشد"
              description="این بازی هنوز خرید غیرلغوشده (اقساطی یا نقدی) ندارد یا فیلترها خیلی محدودکننده‌اند."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="min-w-[900px]">
                {/* Header row */}
                <div
                  className="grid items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-bold text-slate-500"
                  style={{ gridTemplateColumns: gridTemplate }}
                >
                  <div>خریدار</div>
                  <div className="text-center">تعداد</div>
                  <div className="text-center">قیمت</div>
                  <div className="text-center">تخفیف</div>
                  <div className="text-center">قیمت نهایی</div>
                  <div className="text-center">اقساط (سبز = پرداخت‌شده — کلیک = جزئیات)</div>
                </div>

                {filteredRows.map((r) => {
                  const isOpen = expanded.has(r.orderItemId);
                  return (
                    <React.Fragment key={r.orderItemId}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleExpanded(r.orderItemId)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") toggleExpanded(r.orderItemId);
                        }}
                        className="grid cursor-pointer items-center gap-2 border-b border-slate-100 px-3 py-2.5 text-sm transition-colors last:border-b-0 hover:bg-sky-50/40"
                        style={{ gridTemplateColumns: gridTemplate }}
                      >
                        {/* buyer */}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            {isOpen ? (
                              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                            )}
                            <span className="truncate font-semibold text-slate-900">
                              {r.customerName}
                            </span>
                            {isRowOverdue(r) ? (
                              <span
                                title="این خریدار قسط معوق (سررسید گذشته) دارد"
                                className="inline-flex items-center gap-0.5 rounded-full bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-600"
                              >
                                <AlertTriangle className="h-2.5 w-2.5" />
                                معوق
                              </span>
                            ) : null}
                          </div>
                          <div className="truncate text-[11px] text-slate-400">
                            {r.orderNumber}
                            {has("phone") && r.customerPhone ? ` — ${r.customerPhone}` : ""}
                            {has("date") ? ` — ${formatDateFa(r.createdAt)}` : ""}
                          </div>
                          {has("address") && (r.city || r.province || r.fullAddress) ? (
                            <div className="mt-0.5 truncate text-[11px] text-slate-500">
                              {[r.province, r.city].filter(Boolean).join("، ")}
                              {r.fullAddress ? ` — ${r.fullAddress}` : ""}
                              {r.postalCode ? ` (${r.postalCode})` : ""}
                            </div>
                          ) : null}
                          {has("addons") && r.addons?.length ? (
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              <Puzzle className="h-3 w-3 text-violet-500" />
                              {r.addons.map((a) => (
                                <span
                                  key={a.titleFa}
                                  className="rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] text-violet-700"
                                >
                                  {a.titleFa} ×{formatNumberFa(a.quantity)}
                                </span>
                              ))}
                            </div>
                          ) : null}
                          {has("notes") && r.customerNotes ? (
                            <div className="mt-0.5 truncate text-[11px] italic text-slate-400">
                              یادداشت: {r.customerNotes}
                            </div>
                          ) : null}
                        </div>

                        {/* qty */}
                        <div className="text-center tabular-nums text-slate-700">
                          {formatNumberFa(r.quantity)}
                        </div>

                        {/* price */}
                        <div className="text-center">
                          <div className="tabular-nums text-slate-700">{formatToman(r.grossToman)}</div>
                          {r.discountToman > 0 ? (
                            <div className="text-[10px] tabular-nums text-amber-600">
                              −{formatToman(r.discountToman)}
                            </div>
                          ) : null}
                          {has("plan") && r.installmentPlanTitle ? (
                            <div className="text-[10px] text-slate-400">{r.installmentPlanTitle}</div>
                          ) : null}
                        </div>

                        {/* discount */}
                        <div className="text-center tabular-nums">
                          {r.discountToman > 0 ? (
                            <span className="font-semibold text-amber-600">
                              {formatToman(r.discountToman)}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </div>

                        {/* final */}
                        <div className="text-center">
                          <div className="font-bold tabular-nums text-slate-900">
                            {formatToman(r.finalToman)}
                          </div>
                          {has("remaining") ? (
                            <div className="text-[10px] tabular-nums text-rose-500">
                              باقی {formatToman(r.remainingToman)}
                            </div>
                          ) : null}
                        </div>

                        {/* installment chips (a cash line has no stage to show) */}
                        <div>
                          {r.paymentMode === "cash" ? (
                            <div className="flex flex-wrap items-center justify-center gap-1">
                              <span
                                title="خرید نقدی — کل مبلغ پرداخت شده و قسطی ندارد"
                                className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 text-[11px] font-bold text-emerald-700"
                              >
                                <Banknote className="h-3.5 w-3.5" />
                                نقدی
                              </span>
                            </div>
                          ) : (
                          <div className="flex flex-wrap items-center justify-center gap-1">
                            {r.stages.map((s) => {
                              const paid = s.status === "paid";
                              return (
                                <span
                                  key={s.id}
                                  title={
                                    (paid
                                      ? `پرداخت‌شده — ${formatDateFa(s.paidAt)}`
                                      : `سررسید: ${formatDateFa(s.dueAt)}`) +
                                    ` — ${formatToman(s.amountToman)}`
                                  }
                                  className={`inline-flex h-7 min-w-9 items-center justify-center gap-0.5 rounded-lg border text-[11px] font-bold tabular-nums transition-colors ${
                                    paid
                                      ? "border-emerald-600 bg-emerald-500 text-white shadow-sm"
                                      : s.status === "overdue"
                                        ? "border-rose-300 bg-white text-rose-600"
                                        : s.status === "under_review" || s.status === "pending_review"
                                          ? "border-sky-300 bg-sky-50 text-sky-600"
                                          : "border-slate-300 bg-white text-slate-500"
                                  }`}
                                >
                                  {paid ? <Check className="h-3 w-3" /> : null}
                                  {formatNumberFa(s.installmentNumber)}
                                </span>
                              );
                            })}
                          </div>
                          )}
                          <div className="mt-0.5 text-center text-[10px] tabular-nums text-slate-400">
                            {formatToman(r.paidToman)} پرداختی از {formatToman(r.finalToman)}
                          </div>
                        </div>
                      </div>

                      {/* Expanded schedule detail */}
                      {isOpen ? (
                        <div
                          className="border-b border-sky-100 bg-sky-50/40 px-4 py-3 last:border-b-0"
                          style={{ gridColumn: "1 / -1" }}
                        >
                          <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                            <span className="font-bold text-slate-700">
                              زمان‌بندی اقساط — {r.customerName} ({r.orderNumber})
                            </span>
                            {r.paymentMode === "cash" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                                <Banknote className="h-3 w-3" />
                                نقدی — بدون طرح اقساط
                              </span>
                            ) : r.installmentPlanTitle ? (
                              <span>طرح: {r.installmentPlanTitle}</span>
                            ) : null}
                            <span>
                              پرداختی: {formatToman(r.paidToman)} از {formatToman(r.finalToman)}
                            </span>
                            <span className="text-rose-500">
                              باقی‌مانده: {formatToman(r.remainingToman)}
                            </span>
                            {r.customerPhone ? <span dir="ltr">{r.customerPhone}</span> : null}
                          </div>
                          {r.paymentMode === "cash" ? (
                            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
                              این خرید نقدی است و قسط‌بندی ندارد؛ مبلغ وصول‌شده از دفتر
                              پرداخت‌های نقدی خوانده می‌شود (نه از اقساط).
                            </div>
                          ) : (
                          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                                  <th className="px-3 py-1.5 text-start font-bold">قسط</th>
                                  <th className="px-3 py-1.5 text-start font-bold">مبلغ</th>
                                  <th className="px-3 py-1.5 text-start font-bold">سررسید</th>
                                  <th className="px-3 py-1.5 text-start font-bold">وضعیت</th>
                                  <th className="px-3 py-1.5 text-start font-bold">تاریخ پرداخت</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {r.stages.map((s) => {
                                  const paid = s.status === "paid";
                                  const reviewing =
                                    s.status === "under_review" || s.status === "pending_review";
                                  const isOverdue = s.status === "overdue";
                                  return (
                                    <tr key={s.id}>
                                      <td className="px-3 py-1.5 font-bold tabular-nums text-slate-700">
                                        قسط {formatNumberFa(s.installmentNumber)}
                                      </td>
                                      <td className="px-3 py-1.5 tabular-nums text-slate-700">
                                        {formatToman(s.amountToman)}
                                      </td>
                                      <td className="px-3 py-1.5 text-slate-500">
                                        {formatDateFa(s.dueAt)}
                                      </td>
                                      <td className="px-3 py-1.5">
                                        <span
                                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                            paid
                                              ? "bg-emerald-50 text-emerald-700"
                                              : isOverdue
                                                ? "bg-rose-50 text-rose-600"
                                                : reviewing
                                                  ? "bg-sky-50 text-sky-600"
                                                  : "bg-slate-100 text-slate-500"
                                          }`}
                                        >
                                          {paid ? <Check className="h-3 w-3" /> : null}
                                          {isOverdue ? <Minus className="h-3 w-3" /> : null}
                                          {stageStatusFa(s.status)}
                                        </span>
                                      </td>
                                      <td className="px-3 py-1.5 text-slate-500">
                                        {paid ? formatDateFa(s.paidAt) : "—"}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          )}
                        </div>
                      ) : null}
                    </React.Fragment>
                  );
                })}

                {/* Footer totals row */}
                <div
                  className="grid items-center gap-2 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-600"
                  style={{ gridTemplateColumns: gridTemplate }}
                >
                  <div>جمع کل ({formatNumberFa(filteredRows.length)} خریدار)</div>
                  <div className="text-center tabular-nums">
                    {formatNumberFa(filteredRows.reduce((s, r) => s + r.quantity, 0))}
                  </div>
                  <div className="text-center tabular-nums">
                    {formatToman(filteredRows.reduce((s, r) => s + r.grossToman, 0))}
                  </div>
                  <div className="text-center tabular-nums text-amber-600">
                    {formatToman(filteredRows.reduce((s, r) => s + r.discountToman, 0))}
                  </div>
                  <div className="text-center tabular-nums">
                    {formatToman(filteredRows.reduce((s, r) => s + r.finalToman, 0))}
                  </div>
                  <div className="text-center tabular-nums text-emerald-600">
                    {formatToman(filteredRows.reduce((s, r) => s + r.paidToman, 0))} وصول‌شده
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Legend */}
          <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-emerald-600 bg-emerald-500 font-bold text-white">
                <Check className="h-3 w-3" />
              </span>
              قسط پرداخت‌شده
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-sky-300 bg-sky-50 font-bold text-sky-600">
                ۲
              </span>
              در انتظار بررسی رسید
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white font-bold text-slate-500">
                ۲
              </span>
              قسط پرداخت‌نشده (سررسید معمول)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-rose-300 bg-white font-bold text-rose-500">
                <Minus className="h-3 w-3" />
              </span>
              سررسید گذشته (معوق)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-6 items-center justify-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-1.5 font-bold text-emerald-700">
                <Banknote className="h-3 w-3" />
                نقدی
              </span>
              خرید نقدی (بدون قسط)
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}

function TotalCell({
  label,
  value,
  tone = "slate",
}: {
  label: string;
  value: string;
  tone?: "slate" | "green" | "amber" | "rose";
}) {
  const toneCls =
    tone === "green"
      ? "text-emerald-600"
      : tone === "amber"
        ? "text-amber-600"
        : tone === "rose"
          ? "text-rose-600"
          : "text-slate-900";
  return (
    <div>
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
      <div className={`mt-0.5 text-sm font-bold tabular-nums ${toneCls}`}>{value}</div>
    </div>
  );
}
