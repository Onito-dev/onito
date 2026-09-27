"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, X, Eye, GitCompareArrows, AlertTriangle } from "lucide-react";
import type { ApprovalRequest } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, formatNumberFa, type Tone } from "@/lib/format";
import {
  Badge,
  Spinner,
  ErrorBox,
  EmptyState,
  Pagination,
  Modal,
  Field,
  inputCls,
  primaryBtn,
  ghostBtn,
} from "@/components/ui";

type ApprovalRow = ApprovalRequest & {
  requester?: { id: string; displayName?: string | null; phone?: string | null } | null;
  reviewer?: { id: string; displayName?: string | null } | null;
  publisher?: { id: string; nameFa: string; slug: string } | null;
};

const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "در انتظار بررسی", tone: "amber" },
  approved: { label: "تأیید شده", tone: "green" },
  rejected: { label: "رد شده", tone: "red" },
  withdrawn: { label: "لغو شده توسط ناشر", tone: "slate" },
};

const ENTITY_META: Record<string, { label: string; tone: Tone }> = {
  Product: { label: "محصول", tone: "blue" },
  Campaign: { label: "کمپین", tone: "violet" },
  Publisher: { label: "ناشر", tone: "slate" },
};

const STATUS_OPTIONS = ["", "pending", "approved", "rejected", "withdrawn"];
const KIND_OPTIONS = ["", "Product", "Campaign", "Publisher"];

const PAGE_SIZE = 10;

/** Persian labels for the fields a publisher is realistically allowed to propose. */
const FIELD_LABELS: Record<string, string> = {
  titleFa: "عنوان فارسی",
  titleEn: "عنوان انگلیسی",
  slug: "اسلاگ",
  sku: "کد کالا",
  priceToman: "قیمت (تومان)",
  originalPriceToman: "قیمت پیش از تخفیف (تومان)",
  status: "وضعیت",
  productType: "نوع محصول",
  shortDescriptionFa: "توضیح کوتاه",
  descriptionFa: "توضیحات",
  featuresFa: "ویژگی‌ها",
  contentsListFa: "محتویات جعبه",
  coverUrl: "تصویر جلد",
  galleryUrls: "گالری تصاویر",
  videoUrl: "ویدیو",
  installmentSupported: "پشتیبانی از اقساط",
  minPlayers: "حداقل بازیکن",
  maxPlayers: "حداکثر بازیکن",
  minAge: "حداقل سن",
  minPlaytimeMin: "حداقل زمان بازی (دقیقه)",
  maxPlaytimeMin: "حداکثر زمان بازی (دقیقه)",
  designer: "طراح",
  language: "زبان",
  releaseYear: "سال انتشار",
  summaryFa: "خلاصه",
  storyFa: "داستان",
  goalToman: "هدف مالی (تومان)",
  basePriceToman: "قیمت پایه (تومان)",
  earlyBirdPriceToman: "قیمت پیش‌خرید (تومان)",
  minimumOrder: "حداقل سفارش",
  maximumCapacity: "حداکثر ظرفیت",
  startDate: "تاریخ شروع",
  endDate: "تاریخ پایان",
  estimatedDelivery: "زمان تحویل تخمینی",
  risksFa: "ریسک‌ها و چالش‌ها",
  heroBannerUrl: "بنر اصلی",
  nameFa: "نام فارسی",
  nameEn: "نام انگلیسی",
  descriptionLongFa: "توضیحات کامل",
  descriptionShortFa: "توضیح کوتاه",
  logoUrl: "لوگو",
  websiteUrl: "وب‌سایت",
  sharePercent: "درصد سهم ناشر",
  isActive: "فعال",
};

/** Both sides of the diff are JSON, so render them the same readable way. */
function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "بله" : "خیر";
  if (typeof value === "number") return formatNumberFa(value);
  if (typeof value === "string") return value.trim() === "" ? "(خالی)" : value;
  if (Array.isArray(value)) {
    return value.length ? value.map((v) => formatValue(v)).join("، ") : "(خالی)";
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (!entries.length) return "{}";
    return entries.map(([k, v]) => `${k}=${formatValue(v)}`).join(" ، ");
  }
  return String(value);
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (typeof a === "string" && typeof b === "string") return a.trim() === b.trim();
  // The API converts BigInt to Number, so a stored "7000" and a proposed 7000
  // are the same edit, not a change.
  if (typeof a === "number" && typeof b === "string") return String(a) === b.trim();
  if (typeof b === "number" && typeof a === "string") return String(b) === a.trim();
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

type ResolvedEntity =
  | { kind: "found"; label: string; data: Record<string, unknown> }
  | { kind: "missing" }
  | { kind: "error"; message: string };

export default function ApprovalsPage() {
  const { api, me } = useAuth();
  const canReview = (me?.permissions ?? []).includes("approvals.review");

  const [status, setStatus] = useState("pending");
  const [entityKind, setEntityKind] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<ApprovalRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Entity snapshots for the diff, keyed by `${entityKind}:${entityId}`.
  const [entities, setEntities] = useState<Record<string, ResolvedEntity>>({});

  const [reviewFor, setReviewFor] = useState<ApprovalRow | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [pendingDecision, setPendingDecision] = useState<"approved" | "rejected">("approved");

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.approvals
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          status: status || undefined,
          entityKind: entityKind || undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<ApprovalRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت درخواست‌ها");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, status, entityKind]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  /**
   * Resolve each row's target entity so a reviewer sees WHAT is being changed
   * (and against which current values) instead of a bare uuid.
   */
  useEffect(() => {
    let cancelled = false;
    const wanted = rows.filter(
      (row) => !entities[`${row.entityKind}:${row.entityId}`]
    );
    if (!wanted.length) return;

    Promise.all(
      wanted.map(async (row): Promise<[string, ResolvedEntity]> => {
        const key = `${row.entityKind}:${row.entityId}`;
        try {
          const data =
            row.entityKind === "Product"
              ? await api.products.get(row.entityId)
              : row.entityKind === "Campaign"
                ? await api.campaigns.get(row.entityId)
                : await api.publishers.get(row.entityId);
          const record = data as unknown as Record<string, unknown>;
          const label =
            (typeof record.titleFa === "string" && record.titleFa) ||
            (typeof record.nameFa === "string" && record.nameFa) ||
            row.entityId;
          return [key, { kind: "found", label: String(label), data: record }];
        } catch (err) {
          const message = err instanceof Error ? err.message : "خطا در دریافت مورد";
          // A deleted target can never be approved — say so instead of hiding the row.
          const missing = /یافت نشد|not found|404/i.test(message);
          return [key, missing ? { kind: "missing" } : { kind: "error", message }];
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      setEntities((prev) => {
        const next = { ...prev };
        for (const [key, value] of entries) next[key] = value;
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
    // `entities` is deliberately excluded: the guard above already stops refetching.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, api]);

  const diffFor = useCallback(
    (row: ApprovalRow) => {
      const resolved = entities[`${row.entityKind}:${row.entityId}`];
      const changes = (row.proposedChanges ?? {}) as Record<string, unknown>;
      const keys = Object.keys(changes);
      if (!resolved || resolved.kind !== "found") {
        return { rows: keys.map((key) => ({ key, before: undefined, after: changes[key] })), resolved };
      }
      return {
        rows: keys.map((key) => ({
          key,
          before: resolved.data[key],
          after: changes[key],
        })),
        resolved,
      };
    },
    [entities]
  );

  function refresh() {
    fetchPage(page);
  }

  function openReview(row: ApprovalRow, preset?: "approved" | "rejected") {
    setReviewFor(row);
    setReviewNote("");
    setReviewError(null);
    setPendingDecision(preset ?? "approved");
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewFor) return;
    const note = reviewNote.trim();
    if (pendingDecision === "rejected" && !note) {
      setReviewError("برای رد درخواست، ثبت دلیل الزامی است.");
      return;
    }
    setReviewBusy(true);
    setReviewError(null);
    try {
      await api.approvals.review(reviewFor.id, {
        status: pendingDecision,
        reviewNote: note || undefined,
      });
      setReviewFor(null);
      setNotice(
        pendingDecision === "approved"
          ? "درخواست تأیید و تغییرات روی مورد اعمال شد."
          : "درخواست رد شد."
      );
      refresh();
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "خطا در بررسی درخواست");
    } finally {
      setReviewBusy(false);
    }
  }

  const pendingCount = useMemo(
    () => rows.filter((row) => row.status === "pending").length,
    [rows]
  );

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">تأیید تغییرات</h1>
        <p className="mt-1 text-xs text-slate-500">
          درخواست‌های ناشران برای تغییر محصولات، کمپین‌ها و اطلاعات خودشان
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="فیلتر وضعیت درخواست"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s ? STATUS_META[s]?.label ?? s : "همه وضعیت‌ها"}
            </option>
          ))}
        </select>

        <select
          value={entityKind}
          onChange={(e) => {
            setEntityKind(e.target.value);
            setPage(1);
          }}
          aria-label="فیلتر نوع مورد"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          {KIND_OPTIONS.map((k) => (
            <option key={k} value={k}>
              {k ? ENTITY_META[k].label : "همه انواع"}
            </option>
          ))}
        </select>

        <span className="text-xs text-slate-500">
          {status === "pending" || !status
            ? `در انتظار بررسی در این صفحه: ${formatNumberFa(pendingCount)}`
            : null}
        </span>
      </div>

      {error ? <ErrorBox message={error} /> : null}
      {notice ? (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="درخواستی یافت نشد"
          description="با تغییر فیلترها دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">مورد</th>
                  <th className="px-4 py-3 text-start">نوع</th>
                  <th className="px-4 py-3 text-start">ناشر</th>
                  <th className="px-4 py-3 text-start">درخواست‌کننده</th>
                  <th className="px-4 py-3 text-start">فیلدها</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">تاریخ</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const meta = STATUS_META[row.status] ?? {
                    label: row.status,
                    tone: "slate" as Tone,
                  };
                  const kind = ENTITY_META[row.entityKind] ?? {
                    label: row.entityKind,
                    tone: "slate" as Tone,
                  };
                  const resolved = entities[`${row.entityKind}:${row.entityId}`];
                  const changeKeys = Object.keys(row.proposedChanges ?? {});
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-slate-50">
                      <td className="max-w-56 px-4 py-3">
                        <div className="truncate font-medium text-slate-900">
                          {resolved?.kind === "found" ? resolved.label : "…"}
                        </div>
                        {resolved?.kind === "missing" ? (
                          <span className="mt-0.5 flex items-center gap-1 text-[11px] text-red-500">
                            <AlertTriangle className="h-3 w-3" />
                            مورد حذف شده است
                          </span>
                        ) : resolved?.kind === "error" ? (
                          <span className="mt-0.5 block text-[11px] text-amber-600">
                            {resolved.message}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={kind.tone}>{kind.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {row.publisher?.nameFa ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {row.requester?.displayName ?? row.requester?.phone ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex max-w-64 flex-wrap gap-1">
                          {changeKeys.slice(0, 3).map((key) => (
                            <span
                              key={key}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600"
                            >
                              {FIELD_LABELS[key] ?? key}
                            </span>
                          ))}
                          {changeKeys.length > 3 ? (
                            <span className="text-[11px] text-slate-400">
                              +{formatNumberFa(changeKeys.length - 3)}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        {row.reviewNote ? (
                          <div
                            className="mt-1 max-w-48 truncate text-[11px] text-slate-400"
                            title={row.reviewNote}
                          >
                            {row.reviewNote}
                          </div>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatDateFa(row.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openReview(row)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {row.status === "pending" && canReview ? "بررسی" : "مشاهده"}
                          </button>
                          {row.status === "pending" && canReview ? (
                            <>
                              <button
                                type="button"
                                title="تأیید و اعمال تغییرات"
                                onClick={() => openReview(row, "approved")}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-50"
                              >
                                <Check className="h-3.5 w-3.5" />
                                تأیید
                              </button>
                              <button
                                type="button"
                                title="رد درخواست"
                                onClick={() => openReview(row, "rejected")}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                              >
                                <X className="h-3.5 w-3.5" />
                                رد
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} درخواست
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      {/* Review modal: the diff is the whole point of this page. */}
      <Modal
        open={reviewFor !== null}
        onClose={() => !reviewBusy && setReviewFor(null)}
        title="بررسی درخواست تغییر"
        wide
      >
        {reviewFor ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <Badge
                tone={(ENTITY_META[reviewFor.entityKind] ?? { tone: "slate" as Tone }).tone}
              >
                {(ENTITY_META[reviewFor.entityKind] ?? { label: reviewFor.entityKind }).label}
              </Badge>
              <span className="font-semibold text-slate-800">
                {entities[`${reviewFor.entityKind}:${reviewFor.entityId}`]?.kind === "found"
                  ? (entities[`${reviewFor.entityKind}:${reviewFor.entityId}`] as {
                      label: string;
                    }).label
                  : "—"}
              </span>
              <span>·</span>
              <span>{reviewFor.publisher?.nameFa ?? "—"}</span>
              <span>·</span>
              <span>
                درخواست‌کننده:{" "}
                {reviewFor.requester?.displayName ?? reviewFor.requester?.phone ?? "—"}
              </span>
              <span>·</span>
              <span>{formatDateFa(reviewFor.createdAt)}</span>
            </div>

            {entities[`${reviewFor.entityKind}:${reviewFor.entityId}`]?.kind === "missing" ? (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                مورد هدف این درخواست دیگر وجود ندارد؛ تأیید آن ممکن نیست و بهتر است رد شود.
              </div>
            ) : null}

            {reviewFor.proposedChanges ? (
              <div>
                <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-800">
                  <GitCompareArrows className="h-4 w-4 text-indigo-600" />
                  تفاوت با مقادیر فعلی
                </h4>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                        <th className="px-3 py-2 text-start">فیلد</th>
                        <th className="px-3 py-2 text-start">مقدار فعلی</th>
                        <th className="px-3 py-2 text-start">مقدار پیشنهادی</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {diffFor(reviewFor).rows.map((entry) => {
                        const changed = !sameValue(entry.before, entry.after);
                        return (
                          <tr key={entry.key} className={changed ? "bg-amber-50/40" : ""}>
                            <td className="px-3 py-2 font-medium text-slate-700">
                              {FIELD_LABELS[entry.key] ?? entry.key}
                            </td>
                            <td className="px-3 py-2 text-slate-500">
                              {entry.before === undefined ? "—" : formatValue(entry.before)}
                            </td>
                            <td
                              className={`px-3 py-2 ${
                                changed
                                  ? "font-semibold text-emerald-700"
                                  : "text-slate-500"
                              }`}
                            >
                              {formatValue(entry.after)}
                              {!changed ? (
                                <span className="ms-1 text-[10px] text-slate-400">
                                  (بدون تغییر)
                                </span>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {reviewFor.status !== "pending" ? (
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                این درخواست قبلاً
                {reviewFor.status === "approved" ? " تأیید " : " رد "}
                شده است
                {reviewFor.reviewer?.displayName
                  ? ` توسط ${reviewFor.reviewer.displayName}`
                  : ""}
                {reviewFor.reviewNote ? ` — یادداشت: ${reviewFor.reviewNote}` : ""}
                .
              </div>
            ) : !canReview ? (
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                برای بررسی درخواست، دسترسی «approvals.review» لازم است؛ شما فقط می‌توانید
                آن را ببینید.
              </div>
            ) : (
              <form onSubmit={submitReview} className="space-y-3 border-t border-slate-100 pt-3">
                <div className="flex gap-2">
                  {(
                    [
                      { value: "approved", label: "تأیید و اعمال تغییرات" },
                      { value: "rejected", label: "رد درخواست" },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setPendingDecision(option.value)}
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                        pendingDecision === option.value
                          ? option.value === "approved"
                            ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                            : "border-red-500 bg-red-50 text-red-700"
                          : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                <Field
                  label={
                    pendingDecision === "rejected"
                      ? "دلیل رد (برای ناشر ارسال می‌شود) *"
                      : "یادداشت برای ناشر"
                  }
                >
                  <textarea
                    className={inputCls}
                    rows={3}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder={
                      pendingDecision === "rejected"
                        ? "مثلاً: تصویر جلد با راهنمای برند مطابقت ندارد."
                        : "توضیح اختیاری"
                    }
                  />
                </Field>

                {reviewError ? (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                    {reviewError}
                  </p>
                ) : null}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setReviewFor(null)}
                    disabled={reviewBusy}
                    className={ghostBtn}
                  >
                    انصراف
                  </button>
                  <button type="submit" disabled={reviewBusy} className={primaryBtn}>
                    {reviewBusy
                      ? "در حال ثبت…"
                      : pendingDecision === "approved"
                        ? "تأیید و اعمال"
                        : "رد درخواست"}
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
