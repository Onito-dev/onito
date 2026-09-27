"use client";

import React from "react";
import type { Tone } from "@/lib/format";

const TONE_CLASSES: Record<Tone, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
  slate: "bg-slate-100 text-slate-600 ring-slate-200",
};

export function Badge({
  tone = "slate",
  children,
}: {
  tone?: Tone;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
        {value}
      </div>
      {hint ? <div className="mt-1 text-xs text-slate-400">{hint}</div> : null}
    </div>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="در حال بارگذاری"
      className={`inline-block h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600 ${className}`}
    />
  );
}

export function FullScreenSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

/** A shimmering placeholder block. Sweep comes from `@keyframes onito-sweep`. */
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden rounded-md bg-slate-200/70 ${className}`}
    >
      <div className="onito-skeleton absolute inset-y-0 w-1/2 animate-[onito-sweep_1.4s_ease-in-out_infinite] bg-gradient-to-l from-transparent via-white/75 to-transparent" />
    </div>
  );
}

/**
 * Indeterminate bar for an in-flight navigation. Rendered by the sidebar while
 * a nav link is pending so a click gives feedback in the same frame.
 */
export function NavProgress() {
  return (
    <div
      role="progressbar"
      aria-label="در حال باز کردن صفحه"
      className="fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden bg-indigo-100/80"
    >
      <div className="absolute inset-y-0 animate-[onito-progress_1.15s_ease-in-out_infinite] rounded-full bg-gradient-to-l from-indigo-600 via-violet-500 to-indigo-600" />
    </div>
  );
}

/**
 * Route-level loading UI, rendered by `app/(panel)/loading.tsx` inside the
 * panel layout. The sidebar stays put, so navigating only swaps the content
 * area into this state instead of leaving the old page frozen on screen.
 */
export function PageLoading({ label = "در حال بارگذاری…" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="mx-auto max-w-6xl"
    >
      <NavProgress />

      <div className="mb-6 space-y-3">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-3 w-72" />
      </div>

      <div className="mb-8 flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-10 shadow-sm">
        <div className="flex flex-col items-center gap-3">
          <span className="relative flex h-14 w-14 items-center justify-center">
            <span className="absolute inset-0 rounded-full border-[3px] border-slate-200 border-t-indigo-600 border-l-violet-500 animate-spin" />
            <span className="text-base font-black text-indigo-600">O</span>
          </span>
          <span className="text-xs font-semibold text-slate-500">{label}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-5 w-32" />
          </div>
        ))}
      </div>

      <div className="mt-8 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="flex items-center gap-4 border-b border-slate-100 px-4 py-3.5 last:border-b-0"
          >
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-3 flex-1" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 py-16 text-center">
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {description ? (
        <p className="text-xs text-slate-400">{description}</p>
      ) : null}
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {message}
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;

  const windowSize = 2;
  const pages: number[] = [];
  for (
    let p = Math.max(1, page - windowSize);
    p <= Math.min(totalPages, page + windowSize);
    p++
  ) {
    pages.push(p);
  }

  const btn =
    "min-w-9 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <nav
      dir="ltr"
      className="flex items-center justify-center gap-1.5 py-4"
      aria-label="صفحه‌بندی"
    >
      <button
        type="button"
        className={`${btn} bg-white text-slate-600 hover:bg-slate-50`}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        ‹
      </button>
      {pages[0] > 1 ? <span className="px-1 text-slate-400">…</span> : null}
      {pages.map((p) => (
        <button
          key={p}
          type="button"
          className={`${btn} ${
            p === page
              ? "border-indigo-600 bg-indigo-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-50"
          }`}
          onClick={() => onChange(p)}
        >
          {new Intl.NumberFormat("fa-IR").format(p)}
        </button>
      ))}
      {pages[pages.length - 1] < totalPages ? (
        <span className="px-1 text-slate-400">…</span>
      ) : null}
      <button
        type="button"
        className={`${btn} bg-white text-slate-600 hover:bg-slate-50`}
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        ›
      </button>
    </nav>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`my-8 w-full ${wide ? "max-w-3xl" : "max-w-lg"} rounded-2xl bg-white shadow-2xl`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
          <h3 className="text-sm font-bold text-slate-800 sm:text-base">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="بستن"
          >
            ✕
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-600">
        {label}
      </span>
      {children}
    </label>
  );
}

export const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500";
export const primaryBtn =
  "inline-flex items-center justify-center rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50";
export const ghostBtn =
  "inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";
