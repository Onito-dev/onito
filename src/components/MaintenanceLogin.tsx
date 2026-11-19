'use client';

import { useAuth } from '@/src/context/AuthContext';
import { AuthForm } from './AuthForm';

export function MaintenanceLogin() {
  const { user, loading, isDemo, logout } = useAuth();

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-xl flex-col justify-center py-12">
      <p className="mx-auto max-w-md px-6 text-center text-sm leading-7 text-[var(--cs-text-secondary)]">
        در زمان به‌روزرسانی، فقط حساب‌های انتخاب‌شده می‌توانند وارد فروشگاه شوند.
      </p>
      {loading ? (
        <p role="status" className="p-6 text-center">در حال بررسی ورود…</p>
      ) : user && !isDemo ? (
        <section className="mx-4 mt-6 rounded-3xl border border-[var(--cn-200)] bg-[var(--cs-surface)] p-6 sm:mx-10 sm:p-8">
          <h1 className="text-xl font-black">ورود افراد مجاز</h1>
          <p className="mt-2 text-sm text-[var(--cs-text-secondary)]">
            وارد حساب خود شده‌اید. برای بررسی دسترسی به فروشگاه ادامه دهید.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <a href="/" className="inline-flex min-h-11 items-center rounded-xl bg-violet-700 px-4 font-bold text-white hover:bg-violet-800">
              ادامه به فروشگاه
            </a>
            <button type="button" onClick={logout} className="min-h-11 rounded-xl px-3 font-bold text-[var(--cs-text)] underline underline-offset-4">
              ورود با حساب دیگر
            </button>
          </div>
        </section>
      ) : (
        <AuthForm loginOnly onSuccess={() => window.location.assign('/')} />
      )}
    </main>
  );
}
