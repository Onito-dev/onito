'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

/**
 * Reviews (نظرات محصول), as the BACKEND knows them.
 *
 * Everything goes through `/api/reviews*`, which forwards to the NestJS
 * endpoints and passes the caller's token through. Reads work without a session
 * — the backend's OptionalAuthGuard then simply omits the per-caller state
 * (`isMine`, `hasVotedHelpful`, `summary.myReview`) instead of failing.
 */

export interface ReviewAuthor {
  id: string;
  name: string;
  /** Staff/moderation reply — rendered with a badge so it is never confused
   *  with another customer's opinion. */
  isStaff: boolean;
}

export interface ReviewComment {
  id: string;
  reviewId: string;
  parentId?: string;
  body: string;
  status: 'visible' | 'hidden';
  isMine: boolean;
  author: ReviewAuthor;
  createdAt: string;
  replies: ReviewComment[];
}

export interface ProductReview {
  id: string;
  productId: string;
  productTitleFa?: string;
  productSlug?: string;
  rating: number;
  titleFa?: string;
  body: string;
  /** "نقاط قوت" chips. */
  pros: string[];
  /** "نقاط ضعف" chips. */
  cons: string[];
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  /** The author has a PAID order for this product — computed server-side. */
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  hasVotedHelpful: boolean;
  isMine: boolean;
  canModerate: boolean;
  author: ReviewAuthor;
  comments: ReviewComment[];
  commentsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewSummary {
  productId: string;
  averageRating: number;
  reviewsCount: number;
  verifiedCount: number;
  /** [1★, 2★, 3★, 4★, 5★] */
  breakdown: number[];
  myReview?: ProductReview;
}

export interface ReviewDraft {
  rating: number;
  titleFa?: string;
  body: string;
  pros: string[];
  cons: string[];
}

export interface InitialReviews {
  summary: ReviewSummary;
  reviews: { data: ProductReview[]; total: number; totalPages: number };
}

const EMPTY_SUMMARY: ReviewSummary = {
  productId: '',
  averageRating: 0,
  reviewsCount: 0,
  verifiedCount: 0,
  breakdown: [0, 0, 0, 0, 0],
};

async function call<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {}
): Promise<T> {
  const { method = 'GET', body, token } = options;
  const res = await fetch(path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as
    | { success?: boolean; message?: string; data?: T }
    | null;
  if (!res.ok || json?.success === false) {
    // The backend's Persian reason is the whole point of the proxy — keep it.
    throw new Error(json?.message || 'خطا در ارتباط با سرور');
  }
  return (json?.data ?? (json as unknown)) as T;
}

/** Persian short date for a review timestamp. */
export function formatReviewDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(date);
  } catch {
    return '';
  }
}

export interface UseProductReviews {
  summary: ReviewSummary;
  reviews: ProductReview[];
  total: number;
  totalPages: number;
  loading: boolean;
  busy: boolean;
  error: string;
  /** Cleared after a successful write — used for the inline success note. */
  notice: string;
  ratingFilter: number | null;
  verifiedOnly: boolean;
  setRatingFilter: (value: number | null) => void;
  setVerifiedOnly: (value: boolean) => void;
  page: number;
  setPage: (value: number) => void;
  reload: () => Promise<void>;
  saveReview: (draft: ReviewDraft, existingId?: string) => Promise<boolean>;
  removeReview: (id: string) => Promise<boolean>;
  toggleHelpful: (id: string) => Promise<void>;
  addReply: (reviewId: string, body: string, parentId?: string) => Promise<boolean>;
  removeReply: (reviewId: string, commentId: string) => Promise<boolean>;
  clearMessages: () => void;
}

const PAGE_SIZE = 5;

/**
 * One product's reviews: the summary, a filtered/paginated list, and every write
 * the UI can perform. Writes reload the affected slice so the summary, the
 * product aggregate and the thread can never drift from what was just saved.
 */
export function useProductReviews(productId: string, productSlug?: string, initial?: InitialReviews): UseProductReviews {
  const { tokens, isAuthenticated } = useAuth();
  const token = tokens?.accessToken;

  // The ID the SERVER resolved (it can resolve a slug too, and it answers with
  // the id it used). Writes must use it: a page that only knows the slug would
  // otherwise post an empty productId and fail with a technical error.
  const [serverProductId, setServerProductId] = useState('');

  const [summary, setSummary] = useState<ReviewSummary>(initial?.summary ?? EMPTY_SUMMARY);
  const [reviews, setReviews] = useState<ProductReview[]>(initial?.reviews.data ?? []);
  const [total, setTotal] = useState(initial?.reviews.total ?? 0);
  const [totalPages, setTotalPages] = useState(initial?.reviews.totalPages ?? 1);
  const [loading, setLoading] = useState(!initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    // No identifier at all: stop the spinner and say so instead of hanging on a
    // product page that never finishes loading its reviews.
    if (!productId && !productSlug) {
      setLoading(false);
      setError('اطلاعات این محصول کامل نیست و نمایش نظرها ممکن نیست. لطفاً صفحه را دوباره باز کنید.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      // The id wins when present; the slug is the fallback the proxy resolves.
      if (productId) query.set('productId', productId);
      else if (productSlug) query.set('slug', productSlug);
      if (ratingFilter) query.set('rating', String(ratingFilter));
      if (verifiedOnly) query.set('verifiedOnly', 'true');

      const data = await call<{
        productId?: string;
        summary: ReviewSummary;
        reviews: { data: ProductReview[]; total: number; totalPages: number };
      }>(`/api/reviews?${query.toString()}`, { token });
      setServerProductId(data?.productId || data?.summary?.productId || productId);
      setSummary(data?.summary ?? EMPTY_SUMMARY);
      setReviews(data?.reviews?.data ?? []);
      setTotal(data?.reviews?.total ?? 0);
      setTotalPages(Math.max(1, data?.reviews?.totalPages ?? 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت نظرها');
    } finally {
      setLoading(false);
    }
  }, [productId, productSlug, page, ratingFilter, verifiedOnly, token]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Reset to page 1 whenever the filter changes, so the list never looks empty. */
  const applyRatingFilter = useCallback((value: number | null) => {
    setRatingFilter(value);
    setPage(1);
  }, []);
  const applyVerifiedOnly = useCallback((value: boolean) => {
    setVerifiedOnly(value);
    setPage(1);
  }, []);

  async function run<T>(action: () => Promise<T>, successMessage: string): Promise<boolean> {
    if (!isAuthenticated) {
      setError('برای این کار باید وارد حساب کاربری خود شوید.');
      return false;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      await load();
      setNotice(successMessage);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'عملیات انجام نشد');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const saveReview = (draft: ReviewDraft, existingId?: string) =>
    run(
      () =>
        existingId
          ? call(`/api/reviews/${existingId}`, { method: 'PATCH', body: draft, token })
          : call('/api/reviews', {
              method: 'POST',
              // The id the server resolved, or the slug for it to resolve again.
              body: {
                ...draft,
                ...(serverProductId || productId
                  ? { productId: serverProductId || productId }
                  : { slug: productSlug }),
              },
              token,
            }),
      existingId ? 'نظر شما به‌روزرسانی شد.' : 'نظر شما ثبت شد. ممنون از وقتی که گذاشتید!'
    );

  const removeReview = (id: string) =>
    run(() => call(`/api/reviews/${id}`, { method: 'DELETE', token }), 'نظر شما حذف شد.');

  const toggleHelpful = async (id: string) => {
    if (!isAuthenticated) {
      setError('برای رأی دادن به یک نظر باید وارد حساب کاربری خود شوید.');
      return;
    }
    setError('');
    // Optimistic: the count and the toggle are the only things that change, and
    // a failed vote reloads the list to the truth.
    setReviews((current) =>
      current.map((review) =>
        review.id === id
          ? {
              ...review,
              hasVotedHelpful: !review.hasVotedHelpful,
              helpfulCount: review.helpfulCount + (review.hasVotedHelpful ? -1 : 1),
            }
          : review
      )
    );
    try {
      await call(`/api/reviews/${id}/helpful`, { method: 'POST', token });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'رأی ثبت نشد');
      await load();
    }
  };

  const addReply = (reviewId: string, body: string, parentId?: string) =>
    run(
      () =>
        call(`/api/reviews/${reviewId}/comments`, {
          method: 'POST',
          body: parentId ? { body, parentId } : { body },
          token,
        }),
      'پاسخ شما ثبت شد.'
    );

  const removeReply = (reviewId: string, commentId: string) =>
    run(
      () => call(`/api/reviews/${reviewId}/comments/${commentId}`, { method: 'DELETE', token }),
      'پاسخ حذف شد.'
    );

  return {
    summary: summary.myReview ? summary : { ...summary, myReview: undefined },
    reviews,
    total,
    totalPages,
    loading,
    busy,
    error,
    notice,
    ratingFilter,
    verifiedOnly,
    setRatingFilter: applyRatingFilter,
    setVerifiedOnly: applyVerifiedOnly,
    page,
    setPage,
    reload: load,
    saveReview,
    removeReview,
    toggleHelpful,
    addReply,
    removeReply,
    clearMessages: () => {
      setError('');
      setNotice('');
    },
  };
}
