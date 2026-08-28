"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Target, XCircle } from "lucide-react";
import type { Campaign } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { CAMPAIGN_STATUS, formatDateFa, formatNumberFa, formatToman, statusMeta } from "@/lib/format";
import { Badge, ErrorBox, Spinner } from "@/components/ui";

type CampaignDetail = Campaign & {
  product?: { titleFa: string } | null;
  tiers?: Array<{ id: string; titleFa: string; priceToman: number; backersCount: number; limitCount?: number | null; isFeatured?: boolean }>;
  stretchGoals?: Array<{ id: string; titleFa: string; amountToman: number; isUnlocked?: boolean }>;
  faqs?: Array<{ id: string; questionFa: string; answerFa: string }>;
  updates?: Array<{ id: string; titleFa: string; contentFa?: string | null; publishedAt?: string | null; isBackersOnly?: boolean }>;
};

export default function PublisherCampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { api } = useAuth();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.campaigns.get(id).then((result) => {
      if (!cancelled) setCampaign(result as unknown as CampaignDetail);
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت کمپین");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [api, id]);

  useEffect(() => load(), [load]);

  async function cancelCampaign() {
    if (!campaign || !window.confirm(`کمپین «${campaign.titleFa}» لغو شود؟`)) return;
    setCancelling(true);
    setError(null);
    try {
      await api.campaigns.remove(id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در لغو کمپین");
    } finally {
      setCancelling(false);
    }
  }

  if (loading) return <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>;
  if (error) return <ErrorBox message={error} />;
  if (!campaign) return null;

  const progress = campaign.goalToman > 0 ? (campaign.raisedToman / campaign.goalToman) * 100 : 0;
  const canCancel = !["cancelled", "ended", "failed", "fulfilled"].includes(campaign.status);

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/campaigns" aria-label="بازگشت" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"><ArrowRight className="h-4 w-4" /></Link>
          <div>
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold text-slate-900">{campaign.titleFa}</h1><Badge tone={statusMeta(CAMPAIGN_STATUS, campaign.status).tone}>{statusMeta(CAMPAIGN_STATUS, campaign.status).label}</Badge></div>
            <p className="mt-1 text-xs text-slate-500">{campaign.product?.titleFa ?? "—"} · ایجاد {formatDateFa(campaign.createdAt)}</p>
          </div>
        </div>
        {canCancel ? <button type="button" disabled={cancelling} onClick={cancelCampaign} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"><XCircle className="h-4 w-4" />لغو کمپین</button> : null}
      </header>

      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><div className="flex items-center gap-2 text-slate-700"><Target className="h-4 w-4 text-sky-500" /><b>{formatToman(campaign.raisedToman)}</b><span className="text-slate-400">از {formatToman(campaign.goalToman)}</span></div><b className="text-sky-600">{formatNumberFa(Math.round(progress))}٪</b></div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} /></div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {campaign.summaryFa || campaign.storyFa ? <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-2 text-sm font-bold text-slate-900">معرفی کمپین</h2>{campaign.summaryFa ? <p className="text-sm leading-7 text-slate-600">{campaign.summaryFa}</p> : null}{campaign.storyFa ? <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-600">{campaign.storyFa}</p> : null}</section> : null}
          {campaign.tiers?.length ? <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">تی‌رها</h2><div className="divide-y divide-slate-100">{campaign.tiers.map((tier) => <div key={tier.id} className="flex items-center justify-between gap-3 py-2.5"><div><div className="text-sm font-medium text-slate-800">{tier.titleFa}{tier.isFeatured ? <span className="ms-2 text-[11px] text-sky-600">ویژه</span> : null}</div><div className="mt-0.5 text-[11px] text-slate-400">{formatNumberFa(tier.backersCount)} حامی{tier.limitCount ? ` · ظرفیت ${formatNumberFa(tier.limitCount)}` : ""}</div></div><span className="text-sm font-semibold tabular-nums">{formatToman(tier.priceToman)}</span></div>)}</div></section> : null}
          {campaign.stretchGoals?.length ? <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">اهداف کمکی</h2><div className="divide-y divide-slate-100">{campaign.stretchGoals.map((goal) => <div key={goal.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span>{goal.titleFa}</span><span className="flex items-center gap-2"><span className="text-xs text-slate-500">{formatToman(goal.amountToman)}</span><Badge tone={goal.isUnlocked ? "green" : "slate"}>{goal.isUnlocked ? "باز شد" : "بسته"}</Badge></span></div>)}</div></section> : null}
          {campaign.updates?.length ? <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">آپدیت‌ها</h2><div className="space-y-2">{campaign.updates.map((update) => <article key={update.id} className="rounded-lg border border-slate-100 bg-slate-50/60 p-3"><div className="flex items-center justify-between gap-2"><b className="text-sm text-slate-800">{update.titleFa}</b>{update.isBackersOnly ? <Badge tone="violet">فقط حامیان</Badge> : null}</div>{update.contentFa ? <p className="mt-1 text-xs leading-6 text-slate-500">{update.contentFa}</p> : null}<div className="mt-1 text-[11px] text-slate-400">{formatDateFa(update.publishedAt)}</div></article>)}</div></section> : null}
          {campaign.faqs?.length ? <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">سوالات متداول</h2><div className="space-y-2">{campaign.faqs.map((faq) => <div key={faq.id} className="rounded-lg bg-slate-50 px-3 py-2"><b className="text-sm text-slate-800">{faq.questionFa}</b><p className="mt-1 text-xs leading-6 text-slate-500">{faq.answerFa}</p></div>)}</div></section> : null}
          {campaign.risksFa ? <section className="rounded-xl border border-amber-200 bg-amber-50 p-4"><h2 className="mb-1 text-sm font-bold text-amber-800">ریسک‌ها</h2><p className="text-xs leading-6 text-amber-700">{campaign.risksFa}</p></section> : null}
        </div>
        <div className="space-y-4"><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">اطلاعات مالی</h2><dl className="space-y-2 text-xs text-slate-500"><div className="flex justify-between"><dt>قیمت پایه</dt><dd className="text-slate-800">{formatToman(campaign.basePriceToman)}</dd></div>{campaign.earlyBirdPriceToman ? <div className="flex justify-between"><dt>قیمت زودهنگام</dt><dd className="text-emerald-600">{formatToman(campaign.earlyBirdPriceToman)}</dd></div> : null}<div className="flex justify-between"><dt>حداقل سفارش</dt><dd className="text-slate-800">{formatNumberFa(campaign.minimumOrder)}</dd></div>{campaign.maximumCapacity ? <div className="flex justify-between"><dt>ظرفیت</dt><dd className="text-slate-800">{formatNumberFa(campaign.maximumCapacity)}</dd></div> : null}<div className="flex justify-between"><dt>اقساط</dt><dd className="text-slate-800">{campaign.installmentSupported ? "بله" : "خیر"}</dd></div></dl></section><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 text-sm font-bold text-slate-900">زمان‌بندی</h2><dl className="space-y-2 text-xs text-slate-500"><div className="flex justify-between"><dt>شروع</dt><dd>{formatDateFa(campaign.startDate)}</dd></div><div className="flex justify-between"><dt>پایان</dt><dd>{formatDateFa(campaign.endDate)}</dd></div><div className="flex justify-between"><dt>تحویل تخمینی</dt><dd>{formatDateFa(campaign.estimatedDelivery)}</dd></div></dl></section></div>
      </div>
    </div>
  );
}
