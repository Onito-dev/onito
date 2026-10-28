"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, UserPlus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ErrorBox, Field, inputCls, primaryBtn } from "@/components/ui";

export default function NewCustomerPage() {
  const { api, me } = useAuth();
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canCreate = Boolean(me?.roles.some(role => ["admin", "super_admin"].includes(role)) ||
    me?.permissions.includes("orders.create"));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !canCreate) return;
    setError(null);
    if (!phone.trim()) {
      setError("شماره موبایل مشتری را وارد کنید.");
      return;
    }
    setBusy(true);
    try {
      const customer = await api.orders.createCustomer({
        phone: phone.trim(),
        displayName: name.trim() || undefined,
        fullName: name.trim() || undefined,
      });
      router.push(`/customers/${customer.customerId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ثبت مشتری");
    } finally {
      setBusy(false);
    }
  }

  if (me && !canCreate) return <ErrorBox message="شما دسترسی ثبت مشتری جدید را ندارید." />;

  return (
    <div className="mx-auto max-w-xl">
      <Link href="/customers" className="mb-4 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700">
        <ArrowRight className="h-4 w-4" /> بازگشت به مشتریان
      </Link>
      <h1 className="mb-2 flex items-center gap-2 text-xl font-bold text-slate-900">
        <UserPlus className="h-5 w-5 text-indigo-600" /> افزودن مشتری جدید
      </h1>
      <p className="mb-6 text-xs text-slate-500">
        شماره موبایل برای ساخت حساب کافی است. اگر مشتری از قبل وجود داشته باشد، پرونده همان مشتری باز می‌شود.
      </p>
      <form onSubmit={submit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <Field label="شماره موبایل *">
          <input aria-label="شماره موبایل" type="tel" dir="ltr" autoComplete="tel" required
            value={phone} onChange={event => setPhone(event.target.value)} placeholder="09123456789" className={inputCls} />
        </Field>
        <Field label="نام و نام خانوادگی">
          <input aria-label="نام و نام خانوادگی" autoComplete="name" maxLength={80}
            value={name} onChange={event => setName(event.target.value)} className={inputCls} />
        </Field>
        {error && <ErrorBox message={error} />}
        <button type="submit" disabled={busy || !canCreate} className={primaryBtn}>
          {busy ? "در حال ثبت…" : "ثبت مشتری"}
        </button>
      </form>
    </div>
  );
}
