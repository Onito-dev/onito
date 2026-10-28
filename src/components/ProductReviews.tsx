'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  ChevronDown,
  CornerDownLeft,
  MessageSquare,
  Pencil,
  ShieldCheck,
  Star,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  useProductReviews,
  formatReviewDate,
  type ProductReview,
  type ReviewComment,
  type ReviewDraft,
  type ReviewSummary,
} from '../lib/reviews';
import { formatNumberFa } from '../lib/utils';

/**
 * The product page's review tab: the rating summary, the reviews themselves, and
 * the full discussion under each one.
 *
 * Rules the UI mirrors (all enforced by the backend, none of them invented here):
 * writing/replying needs a session, one review per customer per product, the
 * product's own publisher cannot review it, replies nest to a capped depth, and
 * a review only affects the score once it is approved.
 */
export function ProductReviews({
  productId,
  productSlug,
  onReviewsCount,
  initial,
}: {
  productId: string;
  /** Fallback identifier: the reviews proxy resolves a slug to the product id. */
  productSlug?: string;
  /**
   * Reports the live approved-review count so the TAB LABEL can show it. The
   * tab sits outside this component and its original number comes from the
   * page load, so without this the label kept saying «نظرات (۰)» right after a
   * review was written while the summary right below said «از ۱ نظر».
   */
  onReviewsCount?: (count: number) => void;
  initial?: import('../lib/reviews').InitialReviews;
}) {
  const reviews = useProductReviews(productId, productSlug, initial);
  const {
    summary,
    reviews: list,
    total,
    totalPages,
    loading,
    busy,
    error,
    notice,
    ratingFilter,
    verifiedOnly,
    setRatingFilter,
    setVerifiedOnly,
    page,
    setPage,
    saveReview,
    removeReview,
    toggleHelpful,
    addReply,
    removeReply,
    clearMessages,
  } = reviews;

  const [composing, setComposing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const myReview = summary.myReview;
  const liveCount = summary.reviewsCount;

  React.useEffect(() => {
    onReviewsCount?.(liveCount);
    // The callback is intentionally not a dependency: callers pass an inline
    // arrow, and re-running on every render would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveCount]);

  if (loading && !list.length && !summary.reviewsCount) {
    return (
      <div className="flex items-center justify-center gap-2 py-14 text-xs text-[var(--cs-text-muted)]">
        <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-[var(--cs-border-subtle)] border-t-purple-600" />
        در حال دریافت نظرها…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {(error || notice) && (
        <div
          className={`flex items-start justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-semibold ${
            error
              ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {error ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            {error || notice}
          </span>
          <button
            type="button"
            onClick={clearMessages}
            aria-label="بستن پیام"
            className="cursor-pointer rounded-lg p-0.5 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <SummaryPanel
        summary={summary}
        ratingFilter={ratingFilter}
        onRatingFilter={setRatingFilter}
        verifiedOnly={verifiedOnly}
        onVerifiedOnly={setVerifiedOnly}
      />

      {/* ── The caller's own review, or the invitation to write one ── */}
      {myReview && editingId !== myReview.id ? (
        <div className="rounded-3xl border border-purple-500/30 bg-purple-500/5 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-bold text-purple-700 dark:text-purple-300">
              <Pencil className="h-3.5 w-3.5" />
              نظر شما برای این محصول
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  clearMessages();
                  setEditingId(myReview.id);
                }}
                className="cursor-pointer rounded-xl border border-[var(--cs-border-subtle)] px-3 py-1.5 text-[11px] font-semibold text-[var(--cs-text-secondary)] hover:bg-[var(--cs-surface)]"
              >
                ویرایش
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void removeReview(myReview.id)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-rose-500/30 px-3 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
                حذف
              </button>
            </div>
          </div>
          {myReview.status !== 'approved' && (
            <p className="mb-3 rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              {myReview.status === 'pending'
                ? 'نظر شما در انتظار تأیید است و هنوز برای دیگران نمایش داده نمی‌شود.'
                : `نظر شما تأیید نشد.${myReview.rejectionReason ? ` دلیل: ${myReview.rejectionReason}` : ''}`}
            </p>
          )}
          <ReviewBody review={myReview} />
        </div>
      ) : myReview && editingId === myReview.id ? (
        <ReviewForm
          busy={busy}
          submitLabel="ذخیرهٔ تغییرات"
          initial={{
            rating: myReview.rating,
            body: myReview.body,
            titleFa: myReview.titleFa ?? '',
            pros: myReview.pros,
            cons: myReview.cons,
          }}
          onCancel={() => setEditingId(null)}
          onSubmit={async (draft) => {
            const ok = await saveReview(draft, myReview.id);
            if (ok) setEditingId(null);
            return ok;
          }}
        />
      ) : composing ? (
        <ReviewForm
          busy={busy}
          submitLabel="ثبت نظر"
          onCancel={() => setComposing(false)}
          onSubmit={async (draft) => {
            const ok = await saveReview(draft);
            if (ok) setComposing(false);
            return ok;
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-4">
          <div>
            <p className="text-sm font-bold text-[var(--cs-text)]">نظر شما دربارهٔ این بازی چیست؟</p>
            <p className="mt-0.5 text-[11px] text-[var(--cs-text-muted)]">
              با ثبت امتیاز و نوشتن نقاط قوت و ضعف، به خرید دیگران کمک می‌کنید.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              clearMessages();
              setComposing(true);
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-violet-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-purple-900/20 transition-transform active:scale-95"
          >
            <Star className="h-4 w-4" />
            نوشتن نظر
          </button>
        </div>
      )}

      {/* ── The list ── */}
      {list.length === 0 ? (
        <p className="py-8 text-center text-xs text-[var(--cs-text-muted)]">
          {ratingFilter || verifiedOnly
            ? 'با این فیلتر نظری پیدا نشد.'
            : 'هنوز نظری برای این بازی ثبت نشده است. اولین نفر باشید!'}
        </p>
      ) : (
        <ul className="space-y-4">
          {list.map((review) => (
            <ReviewCard
              key={review.id}
              review={review}
              busy={busy}
              onHelpful={() => void toggleHelpful(review.id)}
              onReply={addReply}
              onRemoveReply={removeReply}
            />
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-[var(--cs-text-muted)]">
            {formatNumberFa(total)} نظر — صفحهٔ {formatNumberFa(page)} از {formatNumberFa(totalPages)}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="cursor-pointer rounded-xl border border-[var(--cs-border-subtle)] px-3 py-1.5 text-[11px] font-bold text-[var(--cs-text-secondary)] disabled:opacity-40"
            >
              قبلی
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              className="cursor-pointer rounded-xl border border-[var(--cs-border-subtle)] px-3 py-1.5 text-[11px] font-bold text-[var(--cs-text-secondary)] disabled:opacity-40"
            >
              بعدی
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Summary ─────────────────────────── */

function SummaryPanel({
  summary,
  ratingFilter,
  onRatingFilter,
  verifiedOnly,
  onVerifiedOnly,
}: {
  summary: ReviewSummary;
  ratingFilter: number | null;
  onRatingFilter: (value: number | null) => void;
  verifiedOnly: boolean;
  onVerifiedOnly: (value: boolean) => void;
}) {
  const max = Math.max(1, ...summary.breakdown);

  return (
    <div className="grid gap-5 rounded-3xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-4 sm:p-5 md:grid-cols-[minmax(0,180px)_1fr]">
      <div className="text-center md:border-l md:border-[var(--cs-border-subtle)]">
        <div className="text-4xl font-black text-[var(--cs-text)]">
          {summary.reviewsCount ? summary.averageRating.toLocaleString('fa-IR') : '—'}
        </div>
        <Stars value={summary.averageRating} className="mt-1 justify-center" />
        <p className="mt-2 text-[11px] text-[var(--cs-text-muted)]">
          از {formatNumberFa(summary.reviewsCount)} نظر
        </p>
        {summary.verifiedCount > 0 && (
          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            <BadgeCheck className="h-3.5 w-3.5" />
            {formatNumberFa(summary.verifiedCount)} خرید تأییدشده
          </p>
        )}
      </div>

      <div className="space-y-3">
        <div className="space-y-1.5">
          {[5, 4, 3, 2, 1].map((stars) => {
            const count = summary.breakdown[stars - 1] ?? 0;
            const active = ratingFilter === stars;
            return (
              <button
                key={stars}
                type="button"
                onClick={() => onRatingFilter(active ? null : stars)}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-right transition-colors ${
                  active ? 'bg-purple-500/15' : 'hover:bg-[var(--cs-surface)]'
                }`}
              >
                <span className="w-8 shrink-0 text-[11px] font-bold text-[var(--cs-text-muted)]">
                  {formatNumberFa(stars)} ★
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--cs-border-subtle)]">
                  <span
                    className="block h-full rounded-full bg-amber-400"
                    style={{ width: `${count ? Math.max(6, (count / max) * 100) : 0}%` }}
                  />
                </span>
                <span className="w-8 shrink-0 text-[11px] tabular-nums text-[var(--cs-text-muted)]">
                  {formatNumberFa(count)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onVerifiedOnly(!verifiedOnly)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition-colors ${
              verifiedOnly
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-[var(--cs-border-subtle)] text-[var(--cs-text-secondary)] hover:bg-[var(--cs-surface)]'
            }`}
          >
            <BadgeCheck className="h-3.5 w-3.5" />
            فقط خریدهای تأییدشده
          </button>
          {(ratingFilter || verifiedOnly) && (
            <button
              type="button"
              onClick={() => {
                onRatingFilter(null);
                onVerifiedOnly(false);
              }}
              className="cursor-pointer text-[11px] font-semibold text-purple-700 hover:underline dark:text-purple-300"
            >
              حذف فیلترها
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── Stars ─────────────────────────── */

function Stars({ value, className = '' }: { value: number; className?: string }) {
  return (
    <div className={`flex items-center gap-0.5 ${className}`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`h-4 w-4 ${
            value >= star - 0.25
              ? 'fill-amber-400 text-amber-400'
              : 'text-[var(--cs-border-strong,#cbd5e1)]'
          }`}
        />
      ))}
    </div>
  );
}

function StarPicker({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  const labels = ['', 'ضعیف', 'قابل قبول', 'خوب', 'خیلی خوب', 'عالی'];

  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            disabled={disabled}
            aria-label={`${star} ستاره`}
            onMouseEnter={() => setHover(star)}
            onClick={() => onChange(star)}
            className="cursor-pointer p-0.5 transition-transform hover:scale-110"
          >
            <Star
              className={`h-6 w-6 ${
                shown >= star ? 'fill-amber-400 text-amber-400' : 'text-[var(--cs-text-muted)]'
              }`}
            />
          </button>
        ))}
      </div>
      <span className="text-xs font-bold text-[var(--cs-text-secondary)]">
        {shown ? labels[shown] : 'امتیاز خود را انتخاب کنید'}
      </span>
    </div>
  );
}

/* ─────────────────────────── Forms ─────────────────────────── */

/** A repeatable list of one-line "points" (pros / cons). */
function PointEditor({
  values,
  onChange,
  placeholder,
  tone,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
  tone: 'good' | 'bad';
}) {
  const rows = values.length ? values : [''];
  const accent =
    tone === 'good'
      ? 'border-emerald-500/30 focus:border-emerald-500'
      : 'border-rose-500/30 focus:border-rose-500';

  return (
    <div className="space-y-2">
      {rows.map((value, index) => (
        <div key={index} className="flex items-center gap-2">
          <input
            value={value}
            placeholder={placeholder}
            onChange={(e) => {
              const next = [...rows];
              next[index] = e.target.value;
              onChange(next);
            }}
            className={`flex-1 rounded-xl border bg-[var(--cs-surface)] px-3 py-2 text-xs outline-none ${accent}`}
          />
          <button
            type="button"
            aria-label="حذف این مورد"
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
            className="cursor-pointer rounded-lg p-1.5 text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-raised)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...rows, ''])}
        className="cursor-pointer text-[11px] font-bold text-purple-700 hover:underline dark:text-purple-300"
      >
        + افزودن مورد
      </button>
    </div>
  );
}

function ReviewForm({
  initial,
  onSubmit,
  onCancel,
  busy,
  submitLabel,
}: {
  initial?: { rating: number; body: string; titleFa: string; pros: string[]; cons: string[] };
  onSubmit: (draft: ReviewDraft) => Promise<boolean>;
  onCancel: () => void;
  busy: boolean;
  submitLabel: string;
}) {
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [titleFa, setTitleFa] = useState(initial?.titleFa ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [pros, setPros] = useState<string[]>(initial?.pros ?? []);
  const [cons, setCons] = useState<string[]>(initial?.cons ?? []);

  const tooShort = body.trim().length > 0 && body.trim().length < 10;
  const canSubmit = rating > 0 && body.trim().length >= 10 && !busy;

  /** Blank rows exist while typing but must never be sent. */
  const cleanPoints = (values: string[]) =>
    values.map((v) => v.trim()).filter(Boolean);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!canSubmit) return;
        await onSubmit({
          rating,
          body: body.trim(),
          ...(titleFa.trim() ? { titleFa: titleFa.trim() } : {}),
          pros: cleanPoints(pros),
          cons: cleanPoints(cons),
        });
      }}
      className="space-y-4 rounded-3xl border border-purple-500/30 bg-[var(--cs-surface)] p-4 sm:p-5"
    >
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-[var(--cs-text)]">
          {initial ? 'ویرایش نظر' : 'نوشتن نظر جدید'}
        </h4>
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer rounded-lg p-1 text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-raised)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <StarPicker value={rating} onChange={setRating} disabled={busy} />

      <input
        value={titleFa}
        onChange={(e) => setTitleFa(e.target.value)}
        placeholder="عنوان نظر (اختیاری)"
        maxLength={120}
        className="w-full rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] px-3 py-2 text-xs outline-none focus:border-purple-500"
      />

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={4}
        placeholder="تجربهٔ خودتان از این بازی را بنویسید — کیفیت قطعات، گیم‌پلی، ارزش خرید نسبت به قیمت…"
        className="w-full rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] px-3 py-2 text-xs leading-6 outline-none focus:border-purple-500"
      />
      {tooShort && (
        <p className="text-[11px] text-rose-600 dark:text-rose-400">
          متن نظر باید حداقل ۱۰ کاراکتر باشد.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            نقاط قوت
          </span>
          <PointEditor values={pros} onChange={setPros} placeholder="مثلاً قطعات باکیفیت" tone="good" />
        </div>
        <div>
          <span className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
            <AlertCircle className="h-3.5 w-3.5" />
            نقاط ضعف
          </span>
          <PointEditor values={cons} onChange={setCons} placeholder="مثلاً راهنمای بازی کوتاه است" tone="bad" />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer rounded-xl border border-[var(--cs-border-subtle)] px-4 py-2 text-xs font-bold text-[var(--cs-text-secondary)]"
        >
          انصراف
        </button>
        <button
          type="submit"
          disabled={!canSubmit}
          className="cursor-pointer rounded-xl bg-gradient-to-r from-purple-600 to-violet-600 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-purple-900/20 disabled:opacity-50"
        >
          {busy ? 'در حال ثبت…' : submitLabel}
        </button>
      </div>
    </form>
  );
}

/* ─────────────────────────── Review body ─────────────────────────── */

/** Rating, title, text and the good/bad chips — shared by the list and "my review". */
function ReviewBody({ review }: { review: ProductReview }) {
  return (
    <div className="space-y-3">
      <Stars value={review.rating} />
      {review.titleFa && (
        <h4 className="text-sm font-bold text-[var(--cs-text)]">{review.titleFa}</h4>
      )}
      <p className="whitespace-pre-line text-xs leading-7 text-[var(--cs-text-secondary)] sm:text-sm">
        {review.body}
      </p>
      {(review.pros.length > 0 || review.cons.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {review.pros.length > 0 && (
            <div className="rounded-2xl bg-emerald-500/5 p-3">
              <span className="mb-1.5 block text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                نقاط قوت
              </span>
              <ul className="space-y-1">
                {review.pros.map((point, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-[11px] text-[var(--cs-text-secondary)]">
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {review.cons.length > 0 && (
            <div className="rounded-2xl bg-rose-500/5 p-3">
              <span className="mb-1.5 block text-[11px] font-bold text-rose-700 dark:text-rose-400">
                نقاط ضعف
              </span>
              <ul className="space-y-1">
                {review.cons.map((point, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-[11px] text-[var(--cs-text-secondary)]">
                    <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-rose-500" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── List item ─────────────────────────── */

function ReviewCard({
  review,
  busy,
  onHelpful,
  onReply,
  onRemoveReply,
}: {
  review: ProductReview;
  busy: boolean;
  onHelpful: () => void;
  onReply: (reviewId: string, body: string, parentId?: string) => Promise<boolean>;
  onRemoveReply: (reviewId: string, commentId: string) => Promise<boolean>;
}) {
  const [replying, setReplying] = useState(false);
  const [showReplies, setShowReplies] = useState(true);
  const threadCount = useMemo(() => countThread(review.comments), [review.comments]);

  return (
    <li className="rounded-3xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-500/15 text-xs font-black text-purple-700 dark:text-purple-300">
            {review.author.name.trim().charAt(0) || '؟'}
          </span>
          <div>
            <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--cs-text)]">
              {review.author.name}
              {review.author.isStaff && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                  <ShieldCheck className="h-3 w-3" />
                  تیم اونیتو
                </span>
              )}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-[var(--cs-text-muted)]">
              <span>{formatReviewDate(review.createdAt)}</span>
              {review.isVerifiedPurchase && (
                <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                  <BadgeCheck className="h-3 w-3" />
                  خرید تأییدشده
                </span>
              )}
              {review.isMine && <span className="font-bold text-purple-700 dark:text-purple-300">نظر شما</span>}
              {review.status !== 'approved' && (
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  {review.status === 'pending' ? 'در انتظار تأیید' : 'تأیید نشده'}
                </span>
              )}
            </span>
          </div>
        </div>
      </div>

      <ReviewBody review={review} />

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--cs-border-subtle)] pt-3">
        <button
          type="button"
          onClick={onHelpful}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition-colors ${
            review.hasVotedHelpful
              ? 'border-purple-500/40 bg-purple-500/10 text-purple-700 dark:text-purple-300'
              : 'border-[var(--cs-border-subtle)] text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-raised)]'
          }`}
        >
          <ThumbsUp className="h-3.5 w-3.5" />
          مفید بود
          {review.helpfulCount > 0 && <span>({formatNumberFa(review.helpfulCount)})</span>}
        </button>

        <button
          type="button"
          onClick={() => setReplying((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--cs-border-subtle)] px-3 py-1.5 text-[11px] font-bold text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-raised)]"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          پاسخ
          {threadCount > 0 && <span>({formatNumberFa(threadCount)})</span>}
        </button>
      </div>

      {replying && (
        <div className="mt-3">
          <ReplyForm
            busy={busy}
            autoFocus
            placeholder="پاسخ شما به این نظر…"
            onCancel={() => setReplying(false)}
            onSubmit={async (body) => {
              const ok = await onReply(review.id, body);
              if (ok) setReplying(false);
              return ok;
            }}
          />
        </div>
      )}

      {review.comments.length > 0 && (
        <div className="mt-4 space-y-3 border-t border-[var(--cs-border-subtle)] pt-3">
          <button
            type="button"
            onClick={() => setShowReplies((v) => !v)}
            className="flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-[var(--cs-text-secondary)]"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showReplies ? '' : '-rotate-90'}`}
            />
            {showReplies ? 'بستن پاسخ‌ها' : `نمایش ${formatNumberFa(threadCount)} پاسخ`}
          </button>
          {showReplies && (
            <ul className="space-y-3">
              {review.comments.map((comment) => (
                <CommentNode
                  key={comment.id}
                  comment={comment}
                  reviewId={review.id}
                  depth={0}
                  busy={busy}
                  onReply={onReply}
                  onRemove={onRemoveReply}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

/* ─────────────────────────── Thread ─────────────────────────── */

function CommentNode({
  comment,
  reviewId,
  depth,
  busy,
  onReply,
  onRemove,
}: {
  comment: ReviewComment;
  reviewId: string;
  depth: number;
  busy: boolean;
  onReply: (reviewId: string, body: string, parentId?: string) => Promise<boolean>;
  onRemove: (reviewId: string, commentId: string) => Promise<boolean>;
}) {
  const [replying, setReplying] = useState(false);
  // Deep threads stay readable on a phone by tightening the indent instead of
  // pushing each level off the screen.
  const indent = depth === 0 ? '' : depth === 1 ? 'mr-4 sm:mr-6' : 'mr-3 sm:mr-5';

  return (
    <li className={indent}>
      <div
        className={`rounded-2xl border p-3 ${
          comment.status === 'hidden'
            ? 'border-amber-500/30 bg-amber-500/5'
            : 'border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)]'
        }`}
      >
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[var(--cs-text)]">
            {comment.author.name}
            {comment.author.isStaff && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                <ShieldCheck className="h-3 w-3" />
                تیم اونیتو
              </span>
            )}
            {comment.isMine && (
              <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300">شما</span>
            )}
            {comment.status === 'hidden' && (
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                پنهان‌شده
              </span>
            )}
            <span className="text-[10px] font-normal text-[var(--cs-text-muted)]">
              {formatReviewDate(comment.createdAt)}
            </span>
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setReplying((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface)]"
            >
              <CornerDownLeft className="h-3 w-3" />
              پاسخ
            </button>
            {comment.isMine && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onRemove(reviewId, comment.id)}
                aria-label="حذف پاسخ"
                className="cursor-pointer rounded-lg p-1 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <p className="whitespace-pre-line text-[11px] leading-6 text-[var(--cs-text-secondary)] sm:text-xs">
          {comment.body}
        </p>

        {replying && (
          <div className="mt-2">
            <ReplyForm
              busy={busy}
              autoFocus
              placeholder={`پاسخ به ${comment.author.name}…`}
              onCancel={() => setReplying(false)}
              onSubmit={async (body) => {
                const ok = await onReply(reviewId, body, comment.id);
                if (ok) setReplying(false);
                return ok;
              }}
            />
          </div>
        )}
      </div>

      {comment.replies.length > 0 && (
        <ul className="mt-3 space-y-3">
          {comment.replies.map((child) => (
            <CommentNode
              key={child.id}
              comment={child}
              reviewId={reviewId}
              depth={depth + 1}
              busy={busy}
              onReply={onReply}
              onRemove={onRemove}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function ReplyForm({
  onSubmit,
  onCancel,
  busy,
  placeholder,
  autoFocus,
}: {
  onSubmit: (body: string) => Promise<boolean>;
  onCancel: () => void;
  busy: boolean;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const [body, setBody] = useState('');
  const canSubmit = body.trim().length >= 2 && !busy;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!canSubmit) return;
        await onSubmit(body.trim());
      }}
      className="space-y-2 rounded-2xl border border-purple-500/25 bg-[var(--cs-surface)] p-3"
    >
      <textarea
        value={body}
        autoFocus={autoFocus}
        rows={2}
        onChange={(e) => setBody(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] px-3 py-2 text-[11px] leading-6 outline-none focus:border-purple-500"
      />
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer rounded-xl border border-[var(--cs-border-subtle)] px-3 py-1.5 text-[11px] font-bold text-[var(--cs-text-secondary)]"
        >
          انصراف
        </button>
        <button
          type="submit"
          disabled={!canSubmit}
          className="cursor-pointer rounded-xl bg-purple-600 px-4 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
        >
          {busy ? 'در حال ثبت…' : 'ثبت پاسخ'}
        </button>
      </div>
    </form>
  );
}

/** Every reply at any depth — mirrors `commentsCount` on the backend. */
function countThread(list: ReviewComment[]): number {
  return list.reduce((total, item) => total + 1 + countThread(item.replies), 0);
}
