"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck,
  ChevronDown,
  Eye,
  EyeOff,
  MessageSquare,
  Search,
  ShieldCheck,
  Star,
  Trash2,
} from "lucide-react";
import type { ProductReview, ReviewComment } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, formatNumberFa } from "@/lib/format";
import {
  Badge,
  Spinner,
  ErrorBox,
  EmptyState,
  Pagination,
  Field,
  inputCls,
  primaryBtn,
  ghostBtn,
} from "@/components/ui";

const PAGE_SIZE = 10;

const STATUS_META: Record<string, { label: string; tone: "green" | "amber" | "red" }> = {
  approved: { label: "تأییدشده", tone: "green" },
  pending: { label: "در انتظار تأیید", tone: "amber" },
  rejected: { label: "ردشده", tone: "red" },
};

/**
 * Review moderation.
 *
 * Only APPROVED reviews affect a product's public rating (the backend recomputes
 * the aggregate on every decision), so approving/rejecting here is what actually
 * moves the score. Replies can be hidden instead of deleted: hiding takes the
 * replies written under it out of the public thread too, while deleting destroys
 * the conversation for good.
 */
export default function ReviewsPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState<"" | "pending" | "approved" | "rejected">("");
  const [all, setAll] = useState(false);
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<ProductReview[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.reviews
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          ...(status ? { status } : {}),
          ...(all ? { all: "true" } : {}),
          ...(appliedSearch ? { search: appliedSearch } : {}),
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<ProductReview>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت نظرها");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, status, all, appliedSearch]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  async function decide(id: string, next: "approved" | "rejected", reason?: string) {
    setBusyId(id);
    setError(null);
    try {
      await api.reviews.moderate(id, reason ? { status: next, reason } : { status: next });
      setRejectingId(null);
      setRejectReason("");
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ثبت تصمیم");
    } finally {
      setBusyId(null);
    }
  }

  async function removeRow(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await api.reviews.remove(id);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در حذف نظر");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleReplyVisibility(comment: ReviewComment, reviewId: string) {
    setBusyId(comment.id);
    setError(null);
    try {
      const next = comment.status === "hidden" ? "visible" : "hidden";
      await api.reviews.comments.setStatus(comment.id, next);
      fetchPage(page);
      setExpandedId(reviewId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در تغییر وضعیت پاسخ");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <MessageSquare className="h-5 w-5 text-violet-600" />
          نظرهای محصولات
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          تأیید یا رد نظرها، پنهان‌کردن پاسخ‌ها. فقط نظرهای تأییدشده در امتیاز محصول
          محاسبه می‌شوند.
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setAppliedSearch(searchInput.trim());
          }}
          className="relative min-w-64 flex-1"
        >
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجو در متن نظر…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
          />
        </form>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as "" | "pending" | "approved" | "rejected");
            setAll(true);
            setPage(1);
          }}
          aria-label="فیلتر وضعیت"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-violet-500"
        >
          <option value="">همهٔ نظرهای تأییدشده</option>
          <option value="pending">در انتظار تأیید</option>
          <option value="rejected">ردشده</option>
          <option value="approved">تأییدشده</option>
        </select>
      </div>

      {error ? <ErrorBox message={error} /> : null}

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="نظری یافت نشد"
          description="با تغییر فیلترها یا جستجو دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="space-y-3">
            {rows.map((row) => {
              const meta = STATUS_META[row.status] ?? STATUS_META.pending;
              const expanded = expandedId === row.id;
              const threadCount = countThread(row.comments);
              return (
                <div
                  key={row.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <span className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`h-3.5 w-3.5 ${
                                row.rating >= s
                                  ? "fill-amber-400 text-amber-400"
                                  : "text-slate-300"
                              }`}
                            />
                          ))}
                        </span>
                        {row.isVerifiedPurchase && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <BadgeCheck className="h-3.5 w-3.5" />
                            خرید تأییدشده
                          </span>
                        )}
                        {threadCount > 0 && (
                          <span className="text-[11px] text-slate-500">
                            {formatNumberFa(threadCount)} پاسخ
                          </span>
                        )}
                      </div>
                      <div className="mt-2 text-sm font-bold text-slate-900">
                        {row.productTitleFa ?? row.productId}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {row.author.name}
                        {row.author.isStaff ? " (تیم)" : ""} — {formatDateFa(row.createdAt)}
                      </div>
                      {row.titleFa ? (
                        <div className="mt-2 text-xs font-semibold text-slate-700">{row.titleFa}</div>
                      ) : null}
                      <p className="mt-1 whitespace-pre-line text-xs leading-6 text-slate-600">
                        {row.body}
                      </p>
                      {(row.pros.length > 0 || row.cons.length > 0) && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {row.pros.map((p, i) => (
                            <span
                              key={`p-${i}`}
                              className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200"
                            >
                              + {p}
                            </span>
                          ))}
                          {row.cons.map((c, i) => (
                            <span
                              key={`c-${i}`}
                              className="rounded-lg bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-inset ring-rose-200"
                            >
                              − {c}
                            </span>
                          ))}
                        </div>
                      )}
                      {row.rejectionReason ? (
                        <p className="mt-2 text-[11px] text-rose-600">
                          دلیل رد: {row.rejectionReason}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {row.status !== "approved" && (
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => decide(row.id, "approved")}
                          className={primaryBtn}
                        >
                          تأیید
                        </button>
                      )}
                      {row.status !== "rejected" && (
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => {
                            setRejectingId(rejectingId === row.id ? null : row.id);
                            setRejectReason("");
                          }}
                          className="cursor-pointer rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
                        >
                          رد کردن
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => removeRow(row.id)}
                        title="حذف کامل نظر"
                        className="cursor-pointer rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {rejectingId === row.id && (
                    <div className="mt-3 rounded-xl bg-rose-50/60 p-3">
                      <Field label="دلیل رد (به نویسنده نمایش داده می‌شود)">
                        <input
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="مثلاً توهین‌آمیز بودن یا نامرتبط بودن با محصول"
                          className={inputCls}
                        />
                      </Field>
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => decide(row.id, "rejected", rejectReason.trim() || undefined)}
                          className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          ثبت رد
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingId(null)}
                          className={ghostBtn}
                        >
                          انصراف
                        </button>
                      </div>
                    </div>
                  )}

                  {threadCount > 0 && (
                    <div className="mt-3 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : row.id)}
                        className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-600"
                      >
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${expanded ? "" : "-rotate-90"}`}
                        />
                        {expanded ? "بستن پاسخ‌ها" : `نمایش ${formatNumberFa(threadCount)} پاسخ`}
                      </button>
                      {expanded && (
                        <ul className="mt-3 space-y-2">
                          {row.comments.map((comment) => (
                            <ReplyRow
                              key={comment.id}
                              comment={comment}
                              depth={0}
                              busyId={busyId}
                              onToggle={(target) => toggleReplyVisibility(target, row.id)}
                            />
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} نظر
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}

function ReplyRow({
  comment,
  depth,
  busyId,
  onToggle,
}: {
  comment: ReviewComment;
  depth: number;
  /** The id currently being written, so only THAT row's button spins. */
  busyId: string | null;
  onToggle: (comment: ReviewComment) => void;
}) {
  const busy = busyId === comment.id;
  const hidden = comment.status === "hidden";
  return (
    <li className={depth ? "ms-5" : ""}>
      <div
        className={`flex flex-wrap items-start justify-between gap-2 rounded-xl border p-2.5 ${
          hidden ? "border-amber-200 bg-amber-50/70" : "border-slate-200 bg-slate-50"
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-700">
            {comment.author.name}
            {comment.author.isStaff && (
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-700">
                <ShieldCheck className="h-3 w-3" />
                تیم
              </span>
            )}
            {hidden && <span className="text-[10px] text-amber-700">پنهان‌شده</span>}
          </div>
          <p className="mt-1 whitespace-pre-line text-[11px] leading-5 text-slate-600">
            {comment.body}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggle(comment)}
          title={hidden ? "نمایش این پاسخ" : "پنهان‌کردن این پاسخ و پاسخ‌های زیرش"}
          className="cursor-pointer rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
        >
          {hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
        </button>
      </div>
      {comment.replies.length > 0 && (
        <ul className="mt-2 space-y-2">
          {comment.replies.map((child) => (
            <ReplyRow
              key={child.id}
              comment={child}
              depth={depth + 1}
              busyId={busyId}
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function countThread(list: ReviewComment[]): number {
  return list.reduce((total, item) => total + 1 + countThread(item.replies), 0);
}
