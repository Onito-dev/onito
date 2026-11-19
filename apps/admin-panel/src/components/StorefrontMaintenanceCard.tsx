"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Wrench } from "lucide-react";
import { OnitoApiError } from "@onito/api-client";
import {
  normalizeIranianPhone,
  STOREFRONT_MAINTENANCE_KEY,
  STOREFRONT_MAINTENANCE_REASON_MAX_LENGTH,
  storefrontMaintenanceSchema,
} from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { Badge, ErrorBox, Spinner } from "@/components/ui";

const splitPhones = (value: string) => value.split(/[\n,،;؛]+/).map((phone) => phone.trim()).filter(Boolean);

export default function StorefrontMaintenanceCard() {
  const { api, me } = useAuth();
  const [savedEnabled, setSavedEnabled] = useState<boolean | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [phones, setPhones] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api.content.settings.get(STOREFRONT_MAINTENANCE_KEY).then(({ value }) => {
      if (cancelled) return;
      const settings = storefrontMaintenanceSchema.parse(value);
      setSavedEnabled(settings.enabled);
      setEnabled(settings.enabled);
      setReason(settings.reason);
      setPhones(settings.allowedPhones.join("\n"));
    }).catch((err: unknown) => {
      if (cancelled) return;
      if (err instanceof OnitoApiError && err.status === 404) {
        setSavedEnabled(false);
        return;
      }
      setError(err instanceof OnitoApiError ? err.message : "بارگیری تنظیمات فروشگاه ناموفق بود.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [api, loadAttempt]);

  const ownPhone = me?.user.phone ? normalizeIranianPhone(me.user.phone) : "";
  const canAddOwnPhone = /^09\d{9}$/.test(ownPhone) && !splitPhones(phones).some((phone) => normalizeIranianPhone(phone) === ownPhone);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    setError("");
    const parsed = storefrontMaintenanceSchema.safeParse({ enabled, reason, allowedPhones: splitPhones(phones) });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "تنظیمات فروشگاه را بررسی کنید.");
      return;
    }
    setSaving(true);
    try {
      await api.content.settings.set(STOREFRONT_MAINTENANCE_KEY, parsed.data);
      setSavedEnabled(parsed.data.enabled);
      setReason(parsed.data.reason);
      setPhones(parsed.data.allowedPhones.join("\n"));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ذخیرهٔ تنظیمات فروشگاه ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="storefront-maintenance-title" className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
            <Wrench aria-hidden="true" className="h-5 w-5" />
          </div>
          <div>
            <h2 id="storefront-maintenance-title" className="text-sm font-bold text-slate-900">حالت به‌روزرسانی فروشگاه</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">دسترسی فروشگاه را هنگام انتشار به حساب‌های انتخاب‌شده محدود کنید.</p>
          </div>
        </div>
        {savedEnabled !== null && <Badge tone={savedEnabled ? "amber" : "green"}>{savedEnabled ? "فعال" : "غیرفعال"}</Badge>}
      </header>

      {error && <div role="alert" className="mt-4"><ErrorBox message={error} /></div>}
      {loading ? (
        <div role="status" className="mt-4 flex items-center gap-2 text-sm text-slate-600"><Spinner /> در حال بارگیری…</div>
      ) : savedEnabled === null ? (
        <button type="button" onClick={() => { setLoading(true); setError(""); setLoadAttempt((count) => count + 1); }} className="mt-2 min-h-11 text-sm font-semibold text-indigo-700 underline">
          تلاش دوباره
        </button>
      ) : (
        <form onSubmit={save} className="mt-3">
          <fieldset disabled={saving} className="min-w-0 space-y-3 disabled:opacity-70">
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
              <input type="checkbox" checked={enabled} onChange={(event) => { setEnabled(event.target.checked); setSaved(false); }} className="h-5 w-5 accent-indigo-600" />
              فعال‌سازی حالت به‌روزرسانی
            </label>
            <div>
              <label htmlFor="maintenance-reason" className="block text-sm font-semibold text-slate-800">دلیل به‌روزرسانی</label>
              <p id="maintenance-reason-hint" className="mt-1 text-xs leading-6 text-slate-600">
                اختیاری است. این متن در صفحهٔ به‌روزرسانی به بازدیدکنندگان نمایش داده می‌شود.
              </p>
              <textarea
                id="maintenance-reason"
                aria-describedby="maintenance-reason-hint"
                rows={3}
                maxLength={STOREFRONT_MAINTENANCE_REASON_MAX_LENGTH}
                value={reason}
                onChange={(event) => { setReason(event.target.value); setSaved(false); }}
                placeholder="مثلاً در حال بهبود فرایند ثبت سفارش هستیم."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-6 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
            <div>
              <label htmlFor="maintenance-phones" className="block text-sm font-semibold text-slate-800">شماره موبایل حساب‌های مجاز</label>
              <p id="maintenance-phones-hint" className="mt-1 text-xs leading-6 text-slate-600">
                هر شماره را در یک خط وارد کنید. برای دسترسی شخصی، شمارهٔ حساب خود را هم اضافه کنید.
              </p>
              <textarea
                id="maintenance-phones"
                aria-describedby="maintenance-phones-hint"
                dir="ltr"
                rows={3}
                value={phones}
                onChange={(event) => { setPhones(event.target.value); setSaved(false); }}
                placeholder="09123456789"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
              {canAddOwnPhone && (
                <button type="button" onClick={() => { setPhones([...splitPhones(phones), ownPhone].join("\n")); setSaved(false); }} className="min-h-11 text-sm font-semibold text-indigo-700 underline underline-offset-4">
                  افزودن شمارهٔ حساب من
                </button>
              )}
            </div>
            {enabled && !phones.trim() && <p className="text-sm text-amber-800">با فهرست خالی، فروشگاه برای همه مسدود می‌شود. از همین پنل می‌توانید حالت به‌روزرسانی را خاموش کنید.</p>}
            <div className="flex flex-wrap items-center justify-end gap-3">
              {saved && <p role="status" className="text-sm font-semibold text-emerald-700">تنظیمات ذخیره شد.</p>}
              <button type="submit" className="min-h-11 rounded-lg bg-indigo-700 px-4 text-sm font-semibold text-white hover:bg-indigo-800">
                {saving ? "در حال ذخیره…" : "ذخیرهٔ تنظیمات"}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
