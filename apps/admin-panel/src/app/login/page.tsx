"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { OnitoApiError } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { Spinner, ErrorBox } from "@/components/ui";

export default function LoginPage() {
  const { ready, isAuthenticated, login } = useAuth();
  const router = useRouter();

  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready && isAuthenticated) router.replace("/dashboard");
  }, [ready, isAuthenticated, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(phone.trim(), password);
      router.replace("/dashboard");
    } catch (err) {
      if (err instanceof OnitoApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.message) {
        setError(`خطا در اتصال به سرور: ${err.message}`);
      } else {
        setError("خطا در برقراری ارتباط با سرور. لطفاً دوباره تلاش کنید.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!ready || isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-lg font-black text-white">
            O
          </div>
          <h1 className="text-lg font-bold text-slate-900">پنل مدیریت اونیتو</h1>
          <p className="mt-1 text-xs text-slate-500">
            برای ورود، شماره موبایل و رمز عبور خود را وارد کنید.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          {error ? <ErrorBox message={error} /> : null}

          <div>
            <label
              htmlFor="phone"
              className="mb-1.5 block text-xs font-medium text-slate-600"
            >
              شماره موبایل
            </label>
            <input
              id="phone"
              type="tel"
              dir="ltr"
              autoComplete="username"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0912 345 6789"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-xs font-medium text-slate-600"
            >
              رمز عبور
            </label>
            <input
              id="password"
              type="password"
              dir="ltr"
              autoComplete="current-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting ? <Spinner /> : null}
            ورود به پنل
          </button>

          <p className="text-center text-[11px] leading-relaxed text-slate-400">
            دسترسی به این پنل محدود به کارکنان و مدیران سیستم است.
            <br />
            ورود بدون مجوز ثبت و پیگیری می‌شود.
          </p>
        </form>
      </div>
    </div>
  );
}
