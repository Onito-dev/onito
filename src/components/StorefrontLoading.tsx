'use client';

import React from 'react';
import { Dices } from 'lucide-react';

/**
 * Shimmering placeholder block. The sweep animation (`onito-sweep`) is defined
 * in globals.css so it works without a Tailwind config entry.
 */
export function StorefrontSkeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden rounded-xl bg-[var(--cs-surface-raised)] ${className}`}
    >
      <div className="onito-skeleton absolute inset-y-0 w-1/3 animate-[onito-sweep_1.5s_ease-in-out_infinite] bg-gradient-to-l from-transparent via-white/10 to-transparent" />
    </div>
  );
}

/**
 * Thin indeterminate bar shown while a storefront navigation is in flight, so a
 * nav click is acknowledged in the same frame instead of looking ignored.
 */
export function StorefrontNavProgress() {
  return (
    <div
      role="progressbar"
      aria-label="در حال باز کردن صفحه"
      className="fixed inset-x-0 top-0 z-[60] h-[3px] overflow-hidden bg-violet-500/10"
    >
      <div className="absolute inset-y-0 animate-[onito-progress_1.2s_ease-in-out_infinite] rounded-full bg-gradient-to-l from-violet-600 via-purple-500 to-fuchsia-500" />
    </div>
  );
}

/**
 * The storefront's loading view. Two callers share it:
 *  - `app/loading.tsx` — Next renders it while a route segment is loading,
 *    which is what makes a nav click visibly do something immediately.
 *  - `App` itself, while the catalog request is still in flight, so the first
 *    paint is a skeleton instead of a grid of "داده‌ای یافت نشد" cards.
 */
export function StorefrontLoading({
  label = 'در حال آماده‌سازی فروشگاه…',
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="w-full min-h-screen bg-[var(--cs-canvas)]"
    >
      {/* Indeterminate top bar */}
      <div className="fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden bg-violet-500/10">
        <div className="absolute inset-y-0 animate-[onito-progress_1.2s_ease-in-out_infinite] rounded-full bg-gradient-to-l from-violet-600 via-purple-500 to-fuchsia-500" />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-8">
        {/* Brand + label */}
        <div className="flex flex-col items-center gap-3 py-6">
          <div className="onito-float relative w-14 h-14 rounded-2xl bg-gradient-to-tr from-violet-600 via-purple-600 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-purple-500/25">
            <Dices className="w-7 h-7 text-white stroke-[2.5]" />
          </div>
          <span className="text-xs font-bold text-[var(--cs-text-muted)]">
            {label}
          </span>
        </div>

        {/* Hero */}
        <StorefrontSkeleton className="h-44 sm:h-56 rounded-3xl" />

        {/* Section title */}
        <div className="space-y-3">
          <StorefrontSkeleton className="h-6 w-52" />
          <StorefrontSkeleton className="h-3 w-72 max-w-full" />
        </div>

        {/* Product cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-5">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <div
              key={i}
              className="min-w-0 rounded-3xl border border-[var(--cn-200)]/70 dark:border-white/5 bg-[var(--cs-surface)] p-3 space-y-3"
            >
              <StorefrontSkeleton className="h-32 sm:h-40 rounded-2xl" />
              <StorefrontSkeleton className="h-3.5 w-4/5" />
              <StorefrontSkeleton className="h-3 w-1/2" />
              <StorefrontSkeleton className="h-9 rounded-xl" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default StorefrontLoading;
