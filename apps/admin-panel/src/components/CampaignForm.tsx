"use client";

import { CampaignContentEditor } from "./CampaignContentEditor";
import { RichTextEditor } from '@onito/rich-text/editor';
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import type {
  Campaign,
  CampaignFaqBody,
  CampaignUpdateBody,
  CampaignStatus,
  CampaignTierBody,
  Publisher,
  Product,
  UpdateCampaignBody,
} from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { ErrorBox, Spinner } from "@/components/ui";
import { CAMPAIGN_STATUS, formatToman } from "@/lib/format";

/**
 * One form for both flows: `campaignId` absent = create، present = edit.
 *
 * The create form posts the whole thing; the edit form PATCHes the campaign.
 * Tiers and FAQs that already exist are sent back WITH their id so the backend
 * updates them in place — that is what keeps a tier's `backersCount` and the
 * order lines pointing at it (a delete-and-recreate would reset both).
 */
export default function CampaignForm({ campaignId }: { campaignId?: string }) {
  const { api } = useAuth();
  const router = useRouter();
  const editing = Boolean(campaignId);

  const [publishers, setPublishers] = useState<Publisher[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [original, setOriginal] = useState<CampaignLite | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    titleFa: "",
    titleEn: "",
    slug: "",
    publisherId: "",
    productId: "",
    summaryFa: "",
    storyFa: "",
    risksFa: "",
    orderingGuideFa: "",
    productionProcessFa: "",
    productionTargetFa: "",
    goalToman: "",
    basePriceToman: "",
    earlyBirdPriceToman: "",
    earlyBirdLimit: "",
    minimumOrder: "1",
    maximumCapacity: "",
    targetQuotaCount: "",
    quotaReachedManually: false,
    status: "draft",
    installmentSupported: false,
    startDate: "",
    endDate: "",
    estimatedDelivery: "",
  });
  const [tiers, setTiers] = useState<TierRow[]>([
    { titleFa: "", priceToman: "", sortOrder: "1" },
  ]);
  const [updates, setUpdates] = useState<CampaignUpdateBody[]>([]);
  const [termsFa, setTermsFa] = useState("");
  const [faqs, setFaqs] = useState<FaqRow[]>([]);

  // The linked product owns the campaign's base price — the API pins it on
  // every write — so the form SHOWS that number instead of the stored copy,
  // which can be stale the moment the product's price changes.
  const selectedProductPrice =
    products.find((p) => p.id === form.productId)?.priceToman ??
    (Number(form.basePriceToman) || 0);
  // The campaign mirrors the linked product's cashback rate (like its price):
  // it is set on the PRODUCT, never here, so the two can never disagree.
  const selectedProductCashback = products.find(
    (p) => p.id === form.productId
  )?.cashbackPercent;

  useEffect(() => {
    let cancelled = false;
    setOptionsLoading(true);
    setError(null);

    const jobs: Array<Promise<unknown>> = [
      api.publishers.list({ page: 1, pageSize: 100 }),
      api.products.list({ page: 1, pageSize: 100 }),
    ];
    if (campaignId) jobs.push(api.campaigns.get(campaignId));

    Promise.all(jobs)
      .then(([pubRes, prodRes, campRes]) => {
        if (cancelled) return;
        setPublishers((pubRes as { data: Publisher[] }).data ?? []);
        setProducts((prodRes as { data: Product[] }).data ?? []);

        if (!campRes) return;
        const campaign = campRes as unknown as CampaignLite;
        setOriginal(campaign);
        setUpdates(campaign.updates ?? []);
        setTermsFa(campaign.termsFa ?? "");
        setForm({
          titleFa: campaign.titleFa ?? "",
          titleEn: campaign.titleEn ?? "",
          slug: campaign.slug ?? "",
          publisherId: campaign.publisherId ?? "",
          productId: campaign.productId ?? "",
          summaryFa: campaign.summaryFa ?? "",
          storyFa: campaign.storyFa ?? "",
          risksFa: campaign.risksFa ?? "",
          orderingGuideFa: campaign.orderingGuideFa ?? "",
          productionProcessFa: campaign.productionProcessFa ?? "",
          productionTargetFa: campaign.productionTargetFa ?? "",
          goalToman: numberInput(campaign.goalToman),
          basePriceToman: numberInput(campaign.basePriceToman),
          earlyBirdPriceToman: numberInput(campaign.earlyBirdPriceToman),
          earlyBirdLimit: numberInput(campaign.earlyBirdLimit),
          minimumOrder: numberInput(campaign.minimumOrder) || "1",
          maximumCapacity: numberInput(campaign.maximumCapacity),
          targetQuotaCount: numberInput(campaign.targetQuotaCount),
          quotaReachedManually: campaign.quotaReachedManually ?? false,
          status: campaign.status ?? "draft",
          installmentSupported: Boolean(campaign.installmentSupported),
          startDate: dateInput(campaign.startDate),
          endDate: dateInput(campaign.endDate),
          estimatedDelivery: dateInput(campaign.estimatedDelivery),
        });
        setTiers(
          campaign.tiers?.length
            ? campaign.tiers.map((tier, i) => ({
                id: tier.id,
                titleFa: tier.titleFa ?? "",
                priceToman: numberInput(tier.priceToman),
                sortOrder: numberInput(tier.sortOrder ?? i + 1),
              }))
            : [{ titleFa: "", priceToman: "", sortOrder: "1" }]
        );
        setFaqs(
          (campaign.faqs ?? []).map((faq) => ({
            id: faq.id,
            questionFa: faq.questionFa ?? "",
            answerFa: faq.answerFa ?? "",
          }))
        );
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت اطلاعات کمپین");
      })
      .finally(() => {
        if (!cancelled) setOptionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [api, campaignId]);

  function setField<K extends keyof typeof form>(key: K, value: string | boolean) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  /** Only filled rows become tiers — the API requires a title and a price. */
  function cleanTiers(): CampaignTierBody[] {
    return tiers
      .filter((t) => t.titleFa.trim() && t.priceToman !== "")
      .map((t, i) => ({
        ...(t.id ? { id: t.id } : {}),
        titleFa: t.titleFa.trim(),
        priceToman: Number(t.priceToman) || 0,
        sortOrder: Number(t.sortOrder) || i + 1,
      }));
  }

  function cleanFaqs(): CampaignFaqBody[] {
    return faqs
      .filter((f) => f.questionFa.trim() && f.answerFa.trim())
      .map((f, i) => ({
        ...(f.id ? { id: f.id } : {}),
        questionFa: f.questionFa.trim(),
        answerFa: f.answerFa.trim(),
        sortOrder: i + 1,
      }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalidImages = updates.some(u => {
      const urls = (u.imageUrls ?? []).map(url => url.trim()).filter(Boolean);
      return urls.length > 12 || urls.some(url => { try { return !['http:', 'https:'].includes(new URL(url).protocol); } catch { return true; } });
    });
    if (invalidImages) { setError("نشانی عکس‌ها باید معتبر و با http یا https شروع شود؛ حداکثر ۱۲ عکس برای هر گزارش مجاز است."); return; }
    if (updates.some(u => !u.titleFa.trim() || !u.publishedAt)) { setError("عنوان و تاریخ انتشار هر گزارش را تکمیل کنید."); return; }
    setSubmitting(true);
    setError(null);

    const body: UpdateCampaignBody = {
      titleFa: form.titleFa.trim(),
      slug: form.slug.trim() || `campaign-${Date.now()}`,
      status: form.status as CampaignStatus,
      ...(!editing || form.quotaReachedManually !== (original?.quotaReachedManually ?? false)
        ? { quotaReachedManually: form.quotaReachedManually }
        : {}),
      goalToman: Number(form.goalToman) || 0,
      // `basePriceToman` is deliberately NOT sent: a campaign's base price is
      // the linked product's price, and the API pins it on every write. The
      // order charges the product price for a campaign line without a tier, so
      // letting the two drift apart showed buyers a price nothing charged.
      minimumOrder: Number(form.minimumOrder) || 1,
      installmentSupported: form.installmentSupported,
      tiers: cleanTiers(),
      faqs: cleanFaqs(),
      termsFa: termsFa.trim(),
      updates: updates.map(u => ({ ...u, titleFa: u.titleFa.trim(), imageUrls: (u.imageUrls ?? []).map(url => url.trim()).filter(Boolean) })),
    };
    if (form.titleEn.trim()) body.titleEn = form.titleEn.trim();
    if (form.summaryFa.trim()) body.summaryFa = form.summaryFa.trim();
    if (form.storyFa.trim()) body.storyFa = form.storyFa.trim();
    if (form.risksFa.trim()) body.risksFa = form.risksFa.trim();
    // Pre-order page copy — sent even when EMPTY so the admin can consciously
    // clear it and return to the storefront's built-in default text.
    body.orderingGuideFa = form.orderingGuideFa.trim();
    body.productionProcessFa = form.productionProcessFa.trim();
    body.productionTargetFa = form.productionTargetFa.trim();
    if (form.earlyBirdPriceToman !== "")
      body.earlyBirdPriceToman = Number(form.earlyBirdPriceToman);
    if (form.earlyBirdLimit !== "") body.earlyBirdLimit = Number(form.earlyBirdLimit);
    if (form.maximumCapacity !== "") body.maximumCapacity = Number(form.maximumCapacity);
    if (form.targetQuotaCount !== "") body.targetQuotaCount = Number(form.targetQuotaCount);
    // Dates are non-nullable strings in the API shape, so an empty box means
    // "leave whatever is stored" rather than "clear it".
    if (form.startDate) body.startDate = toIso(form.startDate);
    if (form.endDate) body.endDate = toIso(form.endDate);
    if (form.estimatedDelivery) body.estimatedDelivery = toIso(form.estimatedDelivery);

    try {
      if (editing && campaignId) {
        await api.campaigns.update(campaignId, body);
        router.push(`/campaigns/${campaignId}`);
        router.refresh();
      } else {
        const created = await api.campaigns.create({
          ...body,
          // Repeated after the spread so they land as required (non-optional).
          titleFa: form.titleFa.trim(),
          slug: form.slug.trim() || `campaign-${Date.now()}`,
          publisherId: form.publisherId,
          productId: form.productId,
        });
        router.push(`/campaigns/${created.id}`);
      }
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
          href={editing && campaignId ? `/campaigns/${campaignId}` : "/campaigns"}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50"
          aria-label="بازگشت"
        >
          <ArrowRight className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {editing ? "ویرایش کمپین" : "کمپین جدید"}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {editing
              ? `ویرایش کمپین کیک‌استارتر / پیش‌سفارش${original ? ` — ${original.titleFa}` : ""}`
              : "ساخت کمپین کیک‌استارتر / پیش‌سفارش"}
          </p>
        </div>
      </header>

      {error ? (
        <div className="mb-4">
          <ErrorBox message={error} />
        </div>
      ) : null}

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
              <label className={labelCls}>عنوان انگلیسی</label>
              <input
                dir="ltr"
                value={form.titleEn}
                onChange={(e) => setField("titleEn", e.target.value)}
                className={inputCls}
                placeholder="Persian Premier"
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
                {Object.entries(CAMPAIGN_STATUS).map(([value, meta]) => (
                  <option key={value} value={value}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
            {editing ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                ناشر و محصول پس از ساخت قابل تغییر نیستند.
                <div className="mt-1 font-medium text-slate-700">
                  {original?.publisher?.nameFa ?? "—"} ·{" "}
                  {original?.product?.titleFa ?? "—"}
                </div>
              </div>
            ) : (
              <>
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
                        {p.titleFa} — {formatToman(p.priceToman)}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
            <div className="sm:col-span-2">
              <label className={labelCls}>خلاصه</label>
              <textarea
                rows={2}
                value={form.summaryFa}
                onChange={(e) => setField("summaryFa", e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>داستان کمپین</label>
              <RichTextEditor label="داستان کمپین" value={form.storyFa} onChange={value => setField("storyFa", value)} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>ریسک‌ها</label>
              <RichTextEditor label="ریسک‌های کمپین" value={form.risksFa} onChange={value => setField("risksFa", value)} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>متن «نحوه سفارش» (صفحه پیش‌ثبت‌نام)</label>
              <RichTextEditor label="راهنمای سفارش" value={form.orderingGuideFa} onChange={value => setField("orderingGuideFa", value)} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>متن «روند تولید» (صفحه پیش‌ثبت‌نام)</label>
              <RichTextEditor label="روند تولید" value={form.productionProcessFa} onChange={value => setField("productionProcessFa", value)} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>
                متن «روند حدنصاب تولید» (کارت Production Target)
              </label>
              <RichTextEditor label="روند حدنصاب تولید" value={form.productionTargetFa} onChange={value => setField("productionTargetFa", value)} />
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
              <label className={labelCls}>قیمت پایه (تومان)</label>
              <input
                type="number"
                value={selectedProductPrice}
                readOnly
                disabled
                className={`${inputCls} bg-slate-100`}
              />
              <p className="mt-1 text-[11px] leading-5 text-slate-500">
                قیمت پایه همیشه همان قیمت محصول انتخاب‌شده است؛ برای تغییر آن، قیمت محصول را ویرایش
                کنید.
              </p>
            </div>
            <div>
              <label className={labelCls}>کش‌بک محصول (٪)</label>
              <input
                type="text"
                value={
                  selectedProductCashback != null
                    ? String(selectedProductCashback)
                    : "پیش‌فرض سیستم"
                }
                readOnly
                disabled
                className={`${inputCls} bg-slate-100`}
              />
              <p className="mt-1 text-[11px] leading-5 text-slate-500">
                کش‌بک هر محصول جداگانه تعریف می‌شود؛ کمپین همان نرخ محصول را دارد. برای تغییر،
                محصول را ویرایش کنید.
              </p>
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
              <label className={labelCls}>سقف قیمت زودهنگام</label>
              <input
                type="number"
                min="0"
                value={form.earlyBirdLimit}
                onChange={(e) => setField("earlyBirdLimit", e.target.value)}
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
            <div>
              <label className={labelCls}>تعداد هدف (Quota)</label>
              <input
                type="number"
                min="0"
                value={form.targetQuotaCount}
                onChange={(e) => setField("targetQuotaCount", e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1 self-end pb-2">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.quotaReachedManually}
                  onChange={(e) => setField("quotaReachedManually", e.target.checked)}
                  aria-describedby="campaign-quota-override-help"
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                تأیید دستی حد نصاب
              </label>
              <p id="campaign-quota-override-help" className="text-xs text-slate-600">
                نشان «به حد نصاب رسیده» را حتی پیش از تکمیل تعداد روی کاور نمایش می‌دهد.
              </p>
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
                setTiers((t) => [
                  ...t,
                  { titleFa: "", priceToman: "", sortOrder: String(t.length + 1) },
                ])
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
                    setTiers((t) =>
                      t.map((r, j) => (j === i ? { ...r, titleFa: e.target.value } : r))
                    )
                  }
                  placeholder="عنوان تی‌ر"
                  className={inputCls}
                />
                <input
                  type="number"
                  min="0"
                  value={tier.priceToman}
                  onChange={(e) =>
                    setTiers((t) =>
                      t.map((r, j) => (j === i ? { ...r, priceToman: e.target.value } : r))
                    )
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
          {editing ? (
            <p className="mt-2 text-[11px] text-slate-400">
              تعداد حامیان هر تی‌ر و سفارش‌های ثبت‌شده روی آن با ویرایش حفظ می‌شود؛ فقط تی‌رهایی
              که حذف کنید از سفارش‌ها جدا می‌شوند.
            </p>
          ) : null}
        </section>

        <CampaignContentEditor updates={updates} onChange={setUpdates} termsFa={termsFa} onTermsChange={setTermsFa} />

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
                      setFaqs((f) =>
                        f.map((r, j) => (j === i ? { ...r, questionFa: e.target.value } : r))
                      )
                    }
                    placeholder="سوال"
                    className={inputCls}
                  />
                  <input
                    value={faq.answerFa}
                    onChange={(e) =>
                      setFaqs((f) =>
                        f.map((r, j) => (j === i ? { ...r, answerFa: e.target.value } : r))
                      )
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
            href={editing && campaignId ? `/campaigns/${campaignId}` : "/campaigns"}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
          >
            انصراف
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting ? "در حال ذخیره…" : editing ? "ذخیره تغییرات" : "ثبت کمپین"}
          </button>
        </div>
      </form>
    </div>
  );
}

interface TierRow {
  id?: string;
  titleFa: string;
  priceToman: string;
  sortOrder: string;
}

interface FaqRow {
  id?: string;
  questionFa: string;
  answerFa: string;
}

/** Campaign detail as the API returns it, with the nested rows we edit. */
type CampaignLite = Campaign & {
  updates?: CampaignUpdateBody[];
  publisher?: { id: string; nameFa: string; slug: string } | null;
  product?: { id: string; titleFa: string; slug: string } | null;
  tiers?: Array<{ id: string; titleFa: string; priceToman: number; sortOrder?: number | null }>;
  faqs?: Array<{ id: string; questionFa: string; answerFa: string }>;
};

/** BigInt-safe number → the string an `<input type="number">` wants. */
function numberInput(value: unknown): string {
  if (value === null || value === undefined) return "";
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : "";
}

/** ISO timestamp → `yyyy-mm-dd` for `<input type="date">`. */
function dateInput(value: unknown): string {
  if (!value) return "";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function toIso(value: string): string {
  return new Date(value).toISOString();
}
