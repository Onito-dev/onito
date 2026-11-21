"use client";

import { RichTextEditor } from '@onito/rich-text/editor';
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Image as ImageIcon,
  Package,
  FileText,
  Users,
  Box,
  Settings2,
  Plus,
  Trash2,
  Eye,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  Field,
  inputCls,
  primaryBtn,
  ghostBtn,
  Spinner,
  ErrorBox,
} from "@/components/ui";
import ProductShippingFields from "./ProductShippingFields";
import type { Product, PaymentPlan, ProductShippingMethodBody } from "@onito/shared-types";
import { ImageUploader } from "@/components/ImageUploader";

type ProductDetail = Product & {
  publisher?: { id: string; nameFa: string; slug: string } | null;
};

type PublisherOption = { id: string; nameFa: string };

import ProductSeoFields from './ProductSeoFields';

type FormState = {
  titleFa: string;
  titleEn: string;
  slug: string;
  publisherId: string;
  status: string;
  productType: string;
  priceToman: string;
  originalPriceToman: string;
  /** Per-product cashback override; empty means the global policy rate. */
  cashbackPercent: string;
  useCustomShipping: boolean;
  shippingMethods: ProductShippingMethodBody[];
  sku: string;
  minPlayers: string;
  maxPlayers: string;
  bestPlayerCount: string;
  minPlaytimeMin: string;
  maxPlaytimeMin: string;
  minAge: string;
  complexityWeight: string;
  boxLengthMm: string;
  boxWidthMm: string;
  boxHeightMm: string;
  weightGrams: string;
  designer: string;
  language: string;
  releaseYear: string;
  coverUrl: string;
  galleryText: string;
  videoUrl: string;
  shortDescriptionFa: string;
  descriptionFa: string;
  featuresText: string;
  contentsText: string;
  seoTitle: string;
  seoDescription: string;
  ogImageUrl: string;
  robots: string;
  categoriesText: string;
  mechanismsText: string;
  installmentSupported: boolean;
  torobPayEnabled: boolean;
  torobPayFeePercent: string;
  digipayEnabled: boolean;
  digipayFeePercent: string;
  paymentPlanIds: string[];
};

const TYPE_OPTIONS = [
  { value: "regular", label: "معمولی" },
  { value: "pre_order", label: "پیش‌خرید" },
  { value: "kickstarter", label: "کیک‌استارتر" },
  { value: "coming_soon", label: "به‌زودی" },
  { value: "out_of_stock", label: "ناموجود" },
];

const STATUS_OPTIONS = [
  { value: "draft", label: "پیش‌نویس" },
  { value: "active", label: "فعال (نمایش در سایت)" },
  { value: "archived", label: "بایگانی" },
];

function toForm(p: Partial<ProductDetail> | null): FormState {
  return {
    titleFa: p?.titleFa ?? "",
    titleEn: p?.titleEn ?? "",
    slug: p?.slug ?? "",
    publisherId: p?.publisherId ?? p?.publisher?.id ?? "",
    status: p?.status ?? "draft",
    productType: p?.productType ?? "regular",
    priceToman: p?.priceToman != null ? String(p.priceToman) : "",
    originalPriceToman:
      p?.originalPriceToman != null ? String(p.originalPriceToman) : "",
    cashbackPercent:
      p?.cashbackPercent != null ? String(p.cashbackPercent) : "",
    useCustomShipping: p?.useCustomShipping ?? false,
    shippingMethods: p?.shippingMethods ?? [],
    sku: p?.sku ?? "",
    minPlayers: p?.minPlayers != null ? String(p.minPlayers) : "",
    maxPlayers: p?.maxPlayers != null ? String(p.maxPlayers) : "",
    bestPlayerCount: p?.bestPlayerCount ?? "",
    minPlaytimeMin: p?.minPlaytimeMin != null ? String(p.minPlaytimeMin) : "",
    maxPlaytimeMin: p?.maxPlaytimeMin != null ? String(p.maxPlaytimeMin) : "",
    minAge: p?.minAge != null ? String(p.minAge) : "",
    complexityWeight:
      p?.complexityWeight != null ? String(p.complexityWeight) : "",
    boxLengthMm: p?.boxLengthMm != null ? String(p.boxLengthMm) : "",
    boxWidthMm: p?.boxWidthMm != null ? String(p.boxWidthMm) : "",
    boxHeightMm: p?.boxHeightMm != null ? String(p.boxHeightMm) : "",
    weightGrams: p?.weightGrams != null ? String(p.weightGrams) : "",
    designer: p?.designer ?? "",
    language: p?.language ?? "فارسی",
    releaseYear: p?.releaseYear != null ? String(p.releaseYear) : "",
    coverUrl: p?.coverUrl ?? "",
    galleryText: (p?.galleryUrls ?? []).join("\n"),
    videoUrl: p?.videoUrl ?? "",
    shortDescriptionFa: p?.shortDescriptionFa ?? "",
    descriptionFa: p?.descriptionFa ?? "",
    featuresText: (p?.featuresFa ?? []).join("\n"),
    contentsText: (p?.contentsListFa ?? []).join("\n"),
    seoTitle: p?.seoTitle ?? "",
    seoDescription: p?.seoDescription ?? "",
    ogImageUrl: p?.ogImageUrl ?? "",
    robots: p?.robots ?? "",
    categoriesText: (p?.categories ?? []).join("\n"),
    mechanismsText: (p?.mechanisms ?? []).join("\n"),
    installmentSupported: p?.installmentSupported ?? false,
    torobPayEnabled: p?.torobPayEnabled ?? true,
    torobPayFeePercent: String(p?.torobPayFeePercent ?? ''),
    digipayEnabled: p?.digipayEnabled ?? true,
    digipayFeePercent: String(p?.digipayFeePercent ?? ''),
    paymentPlanIds: p?.paymentPlanIds ?? [],
  };
}

const numOrNull = (v: string): number | undefined => {
  const t = v.trim();
  if (!t) return undefined;
  const n = Number(t.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
};

/** kebab-case slug from a Persian/English title (keeps latin chars/digits). */
function autoSlug(titleFa: string, titleEn: string): string {
  const src = (titleEn.trim() || titleFa.trim()).toLowerCase();
  const slug = src
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "";
}

export default function ProductForm({ productId, initialProduct }: { productId?: string; initialProduct?: Partial<Product> }) {
  const router = useRouter();
  const { api } = useAuth();
  const isEdit = Boolean(productId);

  const [form, setForm] = useState<FormState>(() => toForm(initialProduct ?? null));
  const [publishers, setPublishers] = useState<PublisherOption[]>([]);
  const [loading, setLoading] = useState(isEdit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [slugTouched, setSlugTouched] = useState(isEdit || Boolean(initialProduct?.slug));

  const set = useCallback(
    (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch })),
    []
  );

  const [availablePlans, setAvailablePlans] = useState<PaymentPlan[]>([]);

  useEffect(() => {
    api.paymentPlans
      .list()
      .then((res) => {
        const list = res as unknown as { data?: PaymentPlan[] } | PaymentPlan[];
        const data = Array.isArray(list) ? list : (list.data ?? []);
        setAvailablePlans(data.filter((p) => p.isActive));
      })
      .catch(() => undefined);
  }, [api]);

  useEffect(() => {
    api.publishers
      .list({ pageSize: 100 })
      .then((res) => {
        const pag = res as unknown as { data?: PublisherOption[] };
        setPublishers(pag.data ?? []);
      })
      .catch(() => undefined);
  }, [api]);

  useEffect(() => {
    if (!productId) return;
    let cancelled = false;
    api.products
      .get(productId)
      .then((res) => {
        if (!cancelled) setForm(toForm(res as unknown as ProductDetail));
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت محصول");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, productId]);

  const galleryUrls = useMemo(
    () =>
      form.galleryText
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean),
    [form.galleryText]
  );

  const previewSrc = form.coverUrl.trim() || galleryUrls[0] || "";

  const handleTitleChange = (patch: { titleFa?: string; titleEn?: string }) => {
    setForm((f) => {
      const next = { ...f, ...patch };
      if (!slugTouched) next.slug = autoSlug(next.titleFa, next.titleEn);
      return next;
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.titleFa.trim()) {
      setError("عنوان فارسی الزامی است.");
      return;
    }
    if (!form.publisherId) {
      setError("انتخاب ناشر الزامی است.");
      return;
    }
    if (!isEdit && !form.slug.trim()) {
      setError("اسلاگ الزامی است — با تایپ عنوان به‌صورت خودکار پر می‌شود.");
      return;
    }
    for (const [from, to, label] of [[form.minPlayers, form.maxPlayers, 'تعداد بازیکن'], [form.minPlaytimeMin, form.maxPlaytimeMin, 'زمان بازی']]) {
      const min = numOrNull(from); const max = numOrNull(to);
      if ((min != null && min < 1) || (max != null && max < 1) || (min != null && max != null && min > max)) {
        setError('بازه ' + label + ' معتبر نیست؛ حداقل باید مثبت و کوچک‌تر یا مساوی حداکثر باشد.');
        return;
      }
    }
    if (form.useCustomShipping && (form.shippingMethods.length === 0 || form.shippingMethods.some(method =>
      !method.nameFa.trim() || (method.pricingMode === "fixed" && (!Number.isSafeInteger(method.baseCostToman) || method.baseCostToman < 0))))) {
      setError("حداقل یک روش ارسال با نام و هزینه معتبر تعریف کنید.");
      return;
    }
    setBusy(true);
    setError(null);

    const body: Record<string, unknown> = {
      titleFa: form.titleFa.trim(),
      titleEn: form.titleEn.trim() || undefined,
      slug: form.slug.trim() || undefined,
      publisherId: form.publisherId,
      status: form.status,
      productType: form.productType,
      priceToman: numOrNull(form.priceToman) ?? 0,
      originalPriceToman: numOrNull(form.originalPriceToman),
      // An emptied field clears the override (null = use the policy rate); a
      // value of 0 explicitly means "this product earns no cashback".
      cashbackPercent:
        form.cashbackPercent.trim() === ""
          ? null
          : numOrNull(form.cashbackPercent) ?? null,
      useCustomShipping: form.useCustomShipping,
      shippingMethods: form.useCustomShipping ? form.shippingMethods.map(method => ({
        ...method, nameFa: method.nameFa.trim(),
        baseCostToman: method.pricingMode === "fixed" ? method.baseCostToman : 0,
      })) : undefined,
      sku: form.sku.trim() || undefined,
      minPlayers: numOrNull(form.minPlayers),
      maxPlayers: numOrNull(form.maxPlayers),
      bestPlayerCount: form.bestPlayerCount.trim() || undefined,
      minPlaytimeMin: numOrNull(form.minPlaytimeMin),
      maxPlaytimeMin: numOrNull(form.maxPlaytimeMin),
      minAge: numOrNull(form.minAge),
      complexityWeight: numOrNull(form.complexityWeight),
      boxLengthMm: numOrNull(form.boxLengthMm),
      boxWidthMm: numOrNull(form.boxWidthMm),
      boxHeightMm: numOrNull(form.boxHeightMm),
      weightGrams: numOrNull(form.weightGrams),
      designer: form.designer.trim() || undefined,
      language: form.language.trim() || undefined,
      releaseYear: numOrNull(form.releaseYear),
      coverUrl: form.coverUrl.trim() || undefined,
      galleryUrls,
      videoUrl: form.videoUrl.trim() || undefined,
      shortDescriptionFa: form.shortDescriptionFa.trim() || undefined,
      descriptionFa: form.descriptionFa.trim() || undefined,
      seoTitle: form.seoTitle.trim() || null,
      seoDescription: form.seoDescription.trim() || null,
      ogImageUrl: form.ogImageUrl.trim() || null,
      robots: form.robots.trim() || null,
      categories: [...new Set(form.categoriesText.split(/\n+/).map(s => s.trim()).filter(Boolean))],
      mechanisms: [...new Set(form.mechanismsText.split(/\n+/).map(s => s.trim()).filter(Boolean))],
      featuresFa: form.featuresText
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean),
      contentsListFa: form.contentsText
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean),
      installmentSupported: form.installmentSupported,
      torobPayEnabled: form.torobPayEnabled,
      torobPayFeePercent: form.torobPayFeePercent === '' ? null : Number(form.torobPayFeePercent),
      digipayEnabled: form.digipayEnabled,
      digipayFeePercent: form.digipayFeePercent === '' ? null : Number(form.digipayFeePercent),
      paymentPlanIds: form.installmentSupported ? form.paymentPlanIds : [],
    };

    try {
      if (isEdit) {
        await api.products.update(productId!, body);
      } else {
        await api.products.create(body);
      }
      router.push("/products");
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ذخیرهٔ محصول");
      setBusy(false);
    }
  };

  if (loading)
    return (
      <div className="flex justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );

  return (
    <div className="mx-auto max-w-4xl">
      {!initialProduct && <header className="mb-6 flex items-center gap-3">
        <button
          type="button"
          onClick={() => router.push("/products")}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50"
          aria-label="بازگشت"
        >
          <ArrowRight className="h-4 w-4" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEdit ? "ویرایش محصول" : "محصول جدید"}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            همهٔ اطلاعاتی که فروشگاه برای نمایش محصول نیاز دارد
          </p>
        </div>
      </header>}

      <form onSubmit={submit} className="space-y-5">
        {/* ── Section: identity ─────────────────────────────────────── */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Package className="h-4 w-4 text-violet-600" />
            اطلاعات اصلی
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="عنوان فارسی *">
              <input
                className={inputCls}
                value={form.titleFa}
                onChange={(e) => handleTitleChange({ titleFa: e.target.value })}
                placeholder="کاسکادیا"
                required
              />
            </Field>
            <Field label="عنوان انگلیسی">
              <input
                dir="ltr"
                className={inputCls}
                value={form.titleEn}
                onChange={(e) => handleTitleChange({ titleEn: e.target.value })}
                placeholder="Cascadia"
              />
            </Field>
            <Field label="اسلاگ (آدرس صفحه محصول) *">
              <input
                dir="ltr"
                className={`${inputCls} font-mono text-xs`}
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  set({ slug: e.target.value });
                }}
                placeholder="cascadia-fa"
                required={!isEdit}
              />
            </Field>
            <Field label="ناشر *">
              <select
                className={inputCls}
                value={form.publisherId}
                onChange={(e) => set({ publisherId: e.target.value })}
                required
              >
                <option value="">انتخاب ناشر…</option>
                {publishers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameFa}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="نوع محصول">
              <select
                className={inputCls}
                value={form.productType}
                onChange={(e) => set({ productType: e.target.value })}
              >
                {TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="وضعیت">
              <select
                className={inputCls}
                value={form.status}
                onChange={(e) => set({ status: e.target.value })}
              >
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </section>

        {/* ── Section: pricing ──────────────────────────────────────── */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Settings2 className="h-4 w-4 text-emerald-600" />
            قیمت و فروش
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="قیمت (تومان) *">
              <input
                dir="ltr"
                type="number"
                min={0}
                className={`${inputCls} tabular-nums`}
                value={form.priceToman}
                onChange={(e) => set({ priceToman: e.target.value })}
                placeholder="1250000"
              />
            </Field>
            <Field label="قیمت قبل از تخفیف (تومان)">
              <input
                dir="ltr"
                type="number"
                min={0}
                className={`${inputCls} tabular-nums`}
                value={form.originalPriceToman}
                onChange={(e) => set({ originalPriceToman: e.target.value })}
                placeholder="1500000"
              />
            </Field>
            <Field label="کش‌بک اختصاصی این محصول (٪)">
              <input
                dir="ltr"
                type="number"
                min={0}
                max={100}
                step={1}
                className={`${inputCls} tabular-nums`}
                value={form.cashbackPercent}
                onChange={(e) => set({ cashbackPercent: e.target.value })}
                placeholder="خالی = نرخ پیش‌فرض سیستم"
              />
              <p className="mt-1 text-[11px] leading-5 text-slate-500">
                هر محصول کش‌بک جداگانه دارد؛ خالی بگذارید تا نرخ پیش‌فرض تنظیمات کش‌بک اعمال شود و ۰
                یعنی این محصول کش‌بک ندارد. نرخ روی مبلغ کالا (پس از تخفیف، بدون ارسال و کارمزد
                اقساط) حساب می‌شود.
              </p>
            </Field>
            <Field label="کد کالا (SKU)">
              <input
                dir="ltr"
                className={inputCls}
                value={form.sku}
                onChange={(e) => set({ sku: e.target.value })}
                placeholder="ONI-1001"
              />
            </Field>
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2.5 self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-violet-600"
                  checked={form.installmentSupported}
                  onChange={(e) => set({ installmentSupported: e.target.checked })}
                />
                <span className="text-xs font-semibold text-slate-700">
                  قابل خرید اقساطی است
                </span>
              </label>

              {form.installmentSupported && (
                <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50/50 p-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-violet-950">
                      طرح‌های اقساطی مجاز برای این محصول:
                    </span>
                    {availablePlans.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const allSelected = availablePlans.every((p) =>
                            form.paymentPlanIds.includes(p.id)
                          );
                          set({
                            paymentPlanIds: allSelected
                              ? []
                              : availablePlans.map((p) => p.id),
                          });
                        }}
                        className="text-[11px] font-semibold text-violet-700 hover:text-violet-900"
                      >
                        {availablePlans.every((p) =>
                          form.paymentPlanIds.includes(p.id)
                        )
                          ? "لغو انتخاب همه"
                          : "انتخاب همه طرح‌ها"}
                      </button>
                    )}
                  </div>
                  {availablePlans.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      هیچ طرح اقساطی فعالی در سیستم تعریف نشده است.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {availablePlans.map((plan) => {
                        const checked = form.paymentPlanIds.includes(plan.id);
                        return (
                          <label
                            key={plan.id}
                            className={`flex items-start gap-2.5 rounded-lg border p-2.5 transition-colors cursor-pointer ${
                              checked
                                ? "border-violet-300 bg-white shadow-xs"
                                : "border-slate-200 bg-white/60 hover:bg-white"
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 rounded accent-violet-600"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...form.paymentPlanIds, plan.id]
                                  : form.paymentPlanIds.filter((id) => id !== plan.id);
                                set({ paymentPlanIds: next });
                              }}
                            />
                            <div className="min-w-0 flex-1 text-xs">
                              <div className="font-semibold text-slate-900 flex items-center justify-between gap-2">
                                <span>{plan.nameFa}</span>
                                <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] text-violet-700">
                                  {plan.installmentCount} قسط
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {Number(plan.interestRatePercent) > 0
                                  ? `کارمزد ماهانه: ${plan.interestRatePercent}٪`
                                  : "بدون کارمزد ماهانه"}
                                {plan.fixedFeeToman
                                  ? ` + ${Number(plan.fixedFeeToman).toLocaleString("fa-IR")} تومان هزینه ثابت`
                                  : ""}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  {form.installmentSupported && form.paymentPlanIds.length === 0 && availablePlans.length > 0 && (
                    <p className="mt-2 text-[11px] text-amber-700 bg-amber-50 rounded-md p-2 border border-amber-200">
                      توجه: در صورتی که هیچ طرحی انتخاب نشود، هیچ طرح اقساطی برای این محصول در سایت نمایش داده نخواهد شد.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        <fieldset className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <legend className="px-2 text-sm font-bold text-slate-900">درگاه‌های پرداخت محصول</legend>
          <p className="mb-3 text-xs leading-6 text-slate-600">
            هر درگاه باید در تنظیمات فروشگاه هم فعال باشد. اگر درصد را خالی بگذارید، کارمزد عمومی همان درگاه اعمال می‌شود.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ['دیجی‌پی', 'digipayEnabled', 'digipayFeePercent'],
              ['ترب‌پی', 'torobPayEnabled', 'torobPayFeePercent'],
            ] as const).map(([name, enabled, fee]) => (
              <div key={enabled} className="rounded-xl border border-slate-200 p-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
                  <input type="checkbox" className="h-4 w-4 accent-violet-600"
                    checked={form[enabled]} onChange={e => set({ [enabled]: e.target.checked })} />
                  فعال‌سازی {name}
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>درصد کارمزد {name}</span>
                  <input type="number" min="0" max="100" step="0.01" inputMode="decimal" dir="ltr"
                    className={inputCls} value={form[fee]} placeholder="کارمزد عمومی"
                    onChange={e => set({ [fee]: e.target.value })} />
                </label>
              </div>
            ))}
          </div>
        </fieldset>

        <ProductShippingFields enabled={form.useCustomShipping} methods={form.shippingMethods}
          onChange={(useCustomShipping, shippingMethods) => set({ useCustomShipping, shippingMethods })} />

        {/* ── Section: gameplay ─────────────────────────────────────── */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Users className="h-4 w-4 text-sky-600" />
            مشخصات بازی
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="حداقل بازیکن">
              <input
                dir="ltr"
                type="number"
                min={1}
                className={inputCls}
                value={form.minPlayers}
                onChange={(e) => set({ minPlayers: e.target.value })}
              />
            </Field>
            <Field label="حداکثر بازیکن">
              <input
                dir="ltr"
                type="number"
                min={1}
                className={inputCls}
                value={form.maxPlayers}
                onChange={(e) => set({ maxPlayers: e.target.value })}
              />
            </Field>
            <Field label="ترکیب ایده‌آل">
              <input
                dir="ltr"
                className={inputCls}
                value={form.bestPlayerCount}
                onChange={(e) => set({ bestPlayerCount: e.target.value })}
                placeholder="3-4"
              />
            </Field>
            <Field label="حداقل زمان بازی (دقیقه)">
              <input
                dir="ltr"
                type="number"
                min={0}
                className={inputCls}
                value={form.minPlaytimeMin}
                onChange={(e) => set({ minPlaytimeMin: e.target.value })}
              />
            </Field>
            <Field label="حداکثر زمان بازی (دقیقه)">
              <input
                dir="ltr"
                type="number"
                min={0}
                className={inputCls}
                value={form.maxPlaytimeMin}
                onChange={(e) => set({ maxPlaytimeMin: e.target.value })}
              />
            </Field>
            <Field label="حداقل سن">
              <input
                dir="ltr"
                type="number"
                min={1}
                className={inputCls}
                value={form.minAge}
                onChange={(e) => set({ minAge: e.target.value })}
              />
            </Field>
            <Field label="وزن استراتژی (۱ تا ۵)">
              <input
                dir="ltr"
                type="number"
                min={1}
                max={5}
                step={0.1}
                className={inputCls}
                value={form.complexityWeight}
                onChange={(e) => set({ complexityWeight: e.target.value })}
              />
            </Field>
            <Field label="طراح">
              <input
                dir="ltr"
                className={inputCls}
                value={form.designer}
                onChange={(e) => set({ designer: e.target.value })}
              />
            </Field>
            <Field label="زبان بازی">
              <input
                className={inputCls}
                value={form.language}
                onChange={(e) => set({ language: e.target.value })}
                placeholder="مثلاً فارسی یا انگلیسی"
              />
            </Field>
            <Field label="سال انتشار">
              <input
                dir="ltr"
                type="number"
                className={inputCls}
                value={form.releaseYear}
                onChange={(e) => set({ releaseYear: e.target.value })}
                placeholder="2021"
              />
            </Field>
          </div>
        </section>

        {/* ── Section: box ──────────────────────────────────────────── */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Box className="h-4 w-4 text-amber-600" />
            مشخصات جعبه
          </h2>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="طول (میلی‌متر)">
              <input
                dir="ltr"
                type="number"
                min={0}
                className={inputCls}
                value={form.boxLengthMm}
                onChange={(e) => set({ boxLengthMm: e.target.value })}
              />
            </Field>
            <Field label="عرض (میلی‌متر)">
              <input
                dir="ltr"
                type="number"
                min={0}
                className={inputCls}
                value={form.boxWidthMm}
                onChange={(e) => set({ boxWidthMm: e.target.value })}
              />
            </Field>
            <Field label="ارتفاع (میلی‌متر)">
              <input
                dir="ltr"
                type="number"
                min={0}
                className={inputCls}
                value={form.boxHeightMm}
                onChange={(e) => set({ boxHeightMm: e.target.value })}
              />
            </Field>
            <Field label="وزن (گرم)">
              <input
                dir="ltr"
                type="number"
                min={0}
                className={inputCls}
                value={form.weightGrams}
                onChange={(e) => set({ weightGrams: e.target.value })}
              />
            </Field>
          </div>
        </section>

        {/* ── Section: media ────────────────────────────────────────── */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ImageIcon className="h-4 w-4 text-fuchsia-600" />
              تصاویر و ویدیو
            </h2>
            {previewSrc && (
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                {showPreview ? "بستن پیش‌نمایش" : "پیش‌نمایش تصویر"}
              </button>
            )}
          </div>
          <div className="space-y-4">
            <ImageUploader
              label="تصویر جعبه (کاور)"
              multiple={false}
              hint="این تصویر در لیست فروشگاه و بالای صفحهٔ محصول نمایش داده می‌شود."
              value={form.coverUrl.trim() ? [form.coverUrl.trim()] : []}
              onChange={(urls) => set({ coverUrl: urls[0] ?? "" })}
            />

            <ImageUploader
              label="تصاویر گالری"
              hint="با کلیک روی ستارهٔ هر تصویر می‌توانید آن را به‌عنوان کاور انتخاب کنید."
              value={galleryUrls}
              onChange={(urls) => set({ galleryText: urls.join("\n") })}
            />

            <Field label="ویدیو معرفی (اختیاری)">
              <input
                dir="ltr"
                className={`${inputCls} text-xs`}
                value={form.videoUrl}
                onChange={(e) => set({ videoUrl: e.target.value })}
                placeholder="https://youtube.com/…"
              />
            </Field>
          </div>
          {showPreview && previewSrc && (
            <div className="mt-3 flex flex-wrap gap-3">
              <div className="h-28 w-40 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewSrc}
                  alt="پیش‌نمایش کاور"
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.opacity = "0.2";
                  }}
                />
              </div>
              {galleryUrls.slice(0, 3).map((u, i) => (
                <div
                  key={i}
                  className="h-28 w-40 overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={u}
                    alt={`گالری ${i + 1}`}
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.opacity = "0.2";
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── Section: descriptions ─────────────────────────────────── */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileText className="h-4 w-4 text-indigo-600" />
            توضیحات
          </h2>
          <div className="space-y-4">
            <Field label="توضیح کوتاه (زیر عنوان محصول در سایت)">
              <textarea
                rows={2}
                className={inputCls}
                value={form.shortDescriptionFa}
                onChange={(e) => set({ shortDescriptionFa: e.target.value })}
                placeholder="یک جملهٔ جذاب دربارهٔ بازی…"
              />
            </Field>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-600">توضیح کامل</p>
              <RichTextEditor label="توضیح کامل محصول" value={form.descriptionFa} onChange={value => set({ descriptionFa: value })} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="ویژگی‌ها — هر مورد در یک خط">
                <textarea
                  rows={4}
                  className={inputCls}
                  value={form.featuresText}
                  onChange={(e) => set({ featuresText: e.target.value })}
                  placeholder={"کامپوننت‌های چوبی\nنقشهٔ دولایه"}
                />
              </Field>
              <Field label="محتویات جعبه — هر مورد در یک خط">
                <textarea
                  rows={4}
                  className={inputCls}
                  value={form.contentsText}
                  onChange={(e) => set({ contentsText: e.target.value })}
                  placeholder={"۱ نقشهٔ بازی\n۹۸ کارت"}
                />
              </Field>
            </div>
          </div>
        </section>

        <ProductSeoFields form={form} onChange={set} productId={productId} />

        {error ? <ErrorBox message={error} /> : null}

        <div className="flex items-center justify-end gap-2 pb-4">
          <button
            type="button"
            onClick={() => router.push("/products")}
            className={ghostBtn}
            disabled={busy}
          >
            انصراف
          </button>
          <button type="submit" className={primaryBtn} disabled={busy}>
            <Plus className="h-4 w-4" />
            {busy
              ? "در حال ذخیره…"
              : isEdit
                ? "ذخیرهٔ تغییرات"
                : "ایجاد محصول"}
          </button>
        </div>
      </form>
    </div>
  );
}
