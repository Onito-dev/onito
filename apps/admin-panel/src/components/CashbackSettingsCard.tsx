"use client";

import React, { useEffect, useState } from "react";
import { Percent, Save } from "lucide-react";
import { OnitoApiError } from "@onito/api-client";
import type { CashbackPolicy } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { Badge, ErrorBox, Spinner } from "@/components/ui";

/**
 * The system cashback policy — the `cashback` key of content settings.
 *
 * There is no dedicated endpoint: the rate is one JSON setting
 * (`PUT /v1/content/settings/cashback`), which is why this card owns the whole
 * document. An ABSENT setting means cashback is OFF, and a rate of 0 also
 * credits nothing, so the storefront hides the offer in both cases.
 */
const SETTING_KEY = "cashback";
const OFF: CashbackPolicy = { ratePercent: 0, isActive: false };

function readPolicy(value: unknown): CashbackPolicy {
  if (!value || typeof value !== "object") return OFF;
  const raw = value as { ratePercent?: unknown; isActive?: unknown };
  const rate = Number(raw.ratePercent);
  return {
    ratePercent: Number.isFinite(rate) ? Math.min(Math.max(rate, 0), 100) : 0,
    isActive: raw.isActive === true,
  };
}

export default function CashbackSettingsCard() {
  const { api } = useAuth();

  const [rate, setRate] = useState("0");
  const [isActive, setIsActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.content.settings
      .get(SETTING_KEY)
      .then((setting) => {
        if (cancelled) return;
        const policy = readPolicy((setting as { value?: unknown })?.value);
        setRate(String(policy.ratePercent));
        setIsActive(policy.isActive);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // 404 = the key was never written, which simply means cashback is off.
        if (err instanceof OnitoApiError && err.status !== 404) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  async function save() {
    const ratePercent = Number(rate);
    if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100) {
      setError("نرخ کشبک باید عددی بین ۰ تا ۱۰۰ باشد.");
      return;
    }
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await api.content.settings.set(SETTING_KEY, { ratePercent, isActive });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ذخیرهٔ تنظیم کشبک");
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
            <Percent className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">کش‌بک</span>
              {loading ? (
                <Spinner className="h-4 w-4" />
              ) : isActive && Number(rate) > 0 ? (
                <Badge tone="green">فعال</Badge>
              ) : (
                <Badge tone="amber">غیرفعال</Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              نرخ پیش‌فرض همهٔ محصولات؛ هر محصول می‌تواند در فرم خودش نرخ اختصاصی داشته باشد. نرخ
              روی مبلغ کالا حساب می‌شود: پس از تخفیف، بدون هزینهٔ ارسال و بدون سود/کارمزد اقساط.
            </p>
          </div>
        </div>
      </header>

      {error ? (
        <div className="mt-3">
          <ErrorBox message={error} />
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-600">
            نرخ پیش‌فرض کشبک (درصد)
          </label>
          <input
            type="number"
            min="0"
            max="100"
            step="0.5"
            value={rate}
            onChange={(e) => {
              setRate(e.target.value);
              setSaved(false);
            }}
            className={inputCls}
            disabled={loading}
          />
          <p className="mt-1 text-[11px] text-slate-400">
            صفر یعنی کشبکی پرداخت نمی‌شود.
          </p>
        </div>
        <div className="flex items-end pb-2">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => {
                setIsActive(e.target.checked);
                setSaved(false);
              }}
              disabled={loading}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
نرخ پیش‌فرض برای محصولات بدون نرخ اختصاصی فعال باشد
          </label>
        </div>
      </div>

      <div className="mt-4 space-y-2 rounded-lg bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
        <p>
          کشبک با تأیید هر پرداخت (رسید سفارش، قسط تأییدشده، تسویهٔ دستی قسط یا پرداخت کامل از کیف پول) به کیف
          پول مشتری اضافه می‌شود؛ در سفارش اقساطی، به همان نسبت که پرداخت می‌شود. کل کشبک هر سفارش حداکثر
          «مبلغ کالا × نرخ» است. هر محصول می‌تواند در فرم ویرایش خودش نرخ اختصاصی داشته باشد؛ نرخ
          محصول جایگزین این نرخ پیش‌فرض می‌شود و مستقل از این کلید پرداخت می‌شود، و کمپین پیش‌خرید
          همان نرخ محصول را نشان می‌دهد. نرخ ۰ برای یک محصول یعنی همان محصول کشبک ندارد.
        </p>
        <p>
          کشبک فقط برای تسویهٔ کامل سفارش‌های جدید قابل استفاده است و هرگز برای پرداخت قسط — از جمله اقساط همان
          سفارش — مصرف نمی‌شود. با استرداد یک پرداخت، کشبک آن هم برگشت داده می‌شود.
        </p>
      </div>

      <div className="mt-3 flex items-center justify-end gap-2">
        {saved ? <span className="text-xs font-medium text-emerald-600">ذخیره شد.</span> : null}
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || loading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? "در حال ذخیره…" : "ذخیرهٔ تنظیم کشبک"}
        </button>
      </div>
    </section>
  );
}
