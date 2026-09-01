"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import type { Publisher, Product } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { ErrorBox, Spinner } from "@/components/ui";

interface TierRow {
  titleFa: string;
  priceToman: string;
  sortOrder: string;
}

interface FaqRow {
  questionFa: string;
  answerFa: string;
}

export default function NewCampaignPage() {
  const { api } = useAuth();
  const router = useRouter();

  const [publishers, setPublishers] = useState<Publisher[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    titleFa: "",
    slug: "",
    publisherId: "",
    productId: "",
    goalToman: "",
    basePriceToman: "",
    earlyBirdPriceToman: "",
    minimumOrder: "1",
    maximumCapacity: "",
    status: "draft",
    installmentSupported: false,
    startDate: "",
    endDate: "",
    estimatedDelivery: "",
  });
  const [tiers, setTiers] = useState<TierRow[]>([
    { titleFa: "", priceToman: "", sortOrder: "1" },
  ]);
  const [faqs, setFaqs] = useState<FaqRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.publishers.list({ page: 1, pageSize: 100 }),
      api.products.list({ page: 1, pageSize: 100 }),
    ])
      .then(([pubRes, prodRes]) => {
        if (cancelled) return;
        setPublishers((pubRes as { data: Publisher[] }).data ?? []);
        setProducts((prodRes as { data: Product[] }).data ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت ناشران و محصولات");
      })
      .finally(() => {
        if (!cancelled) setOptionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  function setField<K extends keyof typeof form>(key: K, value: string | boolean) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.campaigns.create({
        titleFa: form.titleFa.trim(),
        slug: form.slug.trim() || `campaign-${Date.now()}`,
        publisherId: form.publisherId,
        productId: form.productId,
        goalToman: Number(form.goalToman) || 0,
        basePriceToman: Number(form.basePriceToman) || 0,
        earlyBirdPriceToman: form.earlyBirdPriceToman
          ? Number(form.earlyBirdPriceToman)
          : undefined,
        minimumOrder: Number(form.minimumOrder) || 1,
        maximumCapacity: form.maximumCapacity
          ? Number(form.maximumCapacity)
          : undefined,
        status: form.status as "draft" | "scheduled" | "active",
        installmentSupported: form.installmentSupported,
        startDate: form.startDate ? new Date(form.startDate).toISOString() : undefined,
        endDate: form.endDate ? new Date(form.endDate).toISOString() : undefined,
        estimatedDelivery: form.estimatedDelivery
          ? new Date(form.estimatedDelivery).toISOString()
          : undefined,
        tiers: tiers
          .filter((t) => t.titleFa.trim() && t.priceToman)
          .map((t) => ({
            titleFa: t.titleFa.trim(),
            priceToman: Number(t.priceToman),
            sortOrder: Number(t.sortOrder) || 1,
          })),
        faqs: faqs
          .filter((f) => f.questionFa.trim() && f.answerFa.trim())
          .map((f, i) => ({
            questionFa: f.questionFa.trim(),
            answerFa: f.answerFa.trim(),
            sortOrder: i + 1,
          })),
      });
      router.push(`/campaigns/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ثبت کمپین");
      setSubmitting(false);
    }
  }

  if (optionsLoading)
    return (
      <div className="flex justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );

  const inputCls =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
  const labelCls = "mb-1.5 block text-xs font-semibold text-slate-600";

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-6 flex items-center gap-3">
        <Link
          href="/campaigns"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50"
          aria-label="بازگشت"
        >
          <ArrowRight className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">کمپین جدید</h1>
          <p className="mt-1 text-xs text-slate-500">ساخت کمپین کیک‌استارتر / پیش‌سفارش</p>
        </div>
      </header>

      {error ? <div className="mb-4"><ErrorBox message={error} /></div> : null}

      <form onSubmit={submit} className="space-y-4">
        {/* Basic info */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-4 text-sm font-bold text-slate-900">اطلاعات پایه</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelCls}>عنوان فارسی *</label>
              <input
                required
                value={form.titleFa}
                onChange={(e) => setField("titleFa", e.target.value)}
                className={inputCls}
                placeholder="مثلاً: پرشین پرایمر"
              />
            </div>
            <div>
              <label className={labelCls}>Slug</label>
              <input
                dir="ltr"
                value={form.slug}
                onChange={(e) => setField("slug", e.target.value)}
                className={inputCls}
                placeholder="persian-premier"
              />
            </div>
            <div>
              <label className={labelCls}>وضعیت</label>
              <select
                value={form.status}
                onChange={(e) => setField("status", e.target.value)}
                className={inputCls}
              >
                <option value="draft">پیش‌نویس</option>
                <option value="scheduled">زمان‌بندی‌شده</option>
                <option value="active">فعال</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>ناشر *</label>
              <select
                required
                value={form.publisherId}
                onChange={(e) => setField("publisherId", e.target.value)}
                className={inputCls}
              >
                <option value="">انتخاب ناشر…</option>
                {publishers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameFa}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>محصول *</label>
              <select
                required
                value={form.productId}
                onChange={(e) => setField("productId", e.target.value)}
                className={inputCls}
              >
                <option value="">انتخاب محصول…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.titleFa}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Financial */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-4 text-sm font-bold text-slate-900">اطلاعات مالی</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className={labelCls}>هدف (تومان) *</label>
              <input
                required
                type="number"
                min="0"
                value={form.goalToman}
                onChange={(e) => setField("goalToman", e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>قیمت پایه (تومان) *</label>
              <input
                required
                type="number"
                min="0"
                value={form.basePriceToman}
                onChange={(e) => setField("basePriceToman", e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>قیمت زودهنگام</label>
              <input
                type="number"
                min="0"
                value={form.earlyBirdPriceToman}
                onChange={(e) => setField("earlyBirdPriceToman", e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>حداقل سفارش</label>
              <input
                type="number"
                min="1"
                value={form.minimumOrder}
                onChange={(e) => setField("minimumOrder", e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>حداکثر ظرفیت</label>
              <input
                type="number"
                min="0"
                value={form.maximumCapacity}
                onChange={(e) => setField("maximumCapacity", e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.installmentSupported}
                  onChange={(e) => setField("installmentSupported", e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                پرداخت اقساطی
              </label>
            </div>
          </div>
        </section>

        {/* Timeline */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-4 text-sm font-bold text-slate-900">زمان‌بندی</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className={labelCls}>شروع</label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setField("startDate", e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>پایان</label>
              <input
                type="date"
                value={form.endDate}
                onChange={(e) => setField("endDate", e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>تحویل تخمینی</label>
              <input
                type="date"
                value={form.estimatedDelivery}
                onChange={(e) => setField("estimatedDelivery", e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        </section>

        {/* Tiers */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">تی‌رها</h2>
            <button
              type="button"
              onClick={() =>
                setTiers((t) => [...t, { titleFa: "", priceToman: "", sortOrder: String(t.length + 1) }])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              افزودن تی‌ر
            </button>
          </div>
          <div className="space-y-2">
            {tiers.map((tier, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  value={tier.titleFa}
                  onChange={(e) =>
                    setTiers((t) => t.map((r, j) => (j === i ? { ...r, titleFa: e.target.value } : r)))
                  }
                  placeholder="عنوان تی‌ر"
                  className={inputCls}
                />
                <input
                  type="number"
                  min="0"
                  value={tier.priceToman}
                  onChange={(e) =>
                    setTiers((t) => t.map((r, j) => (j === i ? { ...r, priceToman: e.target.value } : r)))
                  }
                  placeholder="قیمت (تومان)"
                  className={`${inputCls} w-36`}
                />
                <button
                  type="button"
                  onClick={() => setTiers((t) => t.filter((_, j) => j !== i))}
                  disabled={tiers.length === 1}
                  className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                  aria-label="حذف تی‌ر"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* FAQs */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">سوالات متداول</h2>
            <button
              type="button"
              onClick={() => setFaqs((f) => [...f, { questionFa: "", answerFa: "" }])}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              افزودن سوال
            </button>
          </div>
          <div className="space-y-2">
            {faqs.map((faq, i) => (
              <div key={i} className="flex items-start gap-2">
                <div className="grid flex-1 gap-2 sm:grid-cols-2">
                  <input
                    value={faq.questionFa}
                    onChange={(e) =>
                      setFaqs((f) => f.map((r, j) => (j === i ? { ...r, questionFa: e.target.value } : r)))
                    }
                    placeholder="سوال"
                    className={inputCls}
                  />
                  <input
                    value={faq.answerFa}
                    onChange={(e) =>
                      setFaqs((f) => f.map((r, j) => (j === i ? { ...r, answerFa: e.target.value } : r)))
                    }
                    placeholder="پاسخ"
                    className={inputCls}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setFaqs((f) => f.filter((_, j) => j !== i))}
                  className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                  aria-label="حذف سوال"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {faqs.length === 0 ? (
              <p className="text-xs text-slate-400">سوالی ثبت نشده است.</p>
            ) : null}
          </div>
        </section>

        <div className="flex items-center justify-end gap-2 pb-8">
          <Link
            href="/campaigns"
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
          >
            انصراف
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting ? "در حال ثبت…" : "ثبت کمپین"}
          </button>
        </div>
      </form>
    </div>
  );
}
