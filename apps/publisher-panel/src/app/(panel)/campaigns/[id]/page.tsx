"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Rocket, Target, Pencil, XCircle } from "lucide-react";
import type { Campaign } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
} from "@/lib/format";
import { statusMeta, CAMPAIGN_STATUS } from "@/lib/campaign-format";
import { Badge, Spinner, ErrorBox, Modal } from "@/components/ui";

interface CampaignDetail extends Campaign {
  publisher?: { id: string; nameFa: string; slug: string; logoUrl?: string | null } | null;
  product?: { id: string; titleFa: string; slug: string; coverUrl?: string | null } | null;
  tiers?: Array<{
    id: string;
    titleFa: string;
    priceToman: number;
    backersCount: number;
    limitCount?: number | null;
    isFeatured?: boolean;
  }>;
  stretchGoals?: Array<{ id: string; titleFa: string; amountToman: number; isUnlocked?: boolean }>;
  faqs?: Array<{ id: string; questionFa: string; answerFa: string }>;
  updates?: Array<{ id: string; titleFa: string; publishedAt?: string | null; isBackersOnly?: boolean }>;
}

export default function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { api } = useAuth();

  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const fetchCampaign = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.campaigns
      .get(id)
      .then((res) => {
        if (!cancelled) setCampaign(res as unknown as CampaignDetail);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت کمپین");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, id]);

  useEffect(() => fetchCampaign(), [fetchCampaign]);

  async function publish() {
    setPublishing(true);
    setError(null);
    try {
      await api.campaigns.publish(id);
      fetchCampaign();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در انتشار کمپین");
    } finally {
      setPublishing(false);
    }
  }

  if (loading)
    return (
      <div className="flex justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  if (error) return <ErrorBox message={error} />;
  if (!campaign) return null;

  const canPublish = campaign.status === "draft" || campaign.status === "scheduled";
  const canCancel = campaign.status !== "cancelled";
  const progress = campaign.goalToman > 0 ? (campaign.raisedToman / campaign.goalToman) * 100 : 0;

  // "Delete" is a soft cancel: the campaign leaves the storefront, order
  // history and reports stay.
  async function cancel() {
    setCancelBusy(true);
    setCancelError(null);
    try {
      await api.campaigns.remove(id);
      setCancelOpen(false);
      fetchCampaign();
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : "خطا در لغو کمپین");
    } finally {
      setCancelBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/campaigns"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50"
            aria-label="بازگشت"
          >
            <ArrowRight className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{campaign.titleFa}</h1>
              <Badge tone={statusMeta(CAMPAIGN_STATUS, campaign.status).tone}>
                {statusMeta(CAMPAIGN_STATUS, campaign.status).label}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              <span dir="ltr">{campaign.slug}</span> · ایجاد {formatDateFa(campaign.createdAt)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/campaigns/${id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Pencil className="h-4 w-4" />
            ویرایش کمپین
          </Link>
          {canPublish ? (
            <button
              type="button"
              disabled={publishing}
              onClick={publish}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-700 disabled:opacity-60"
            >
              <Rocket className="h-4 w-4" />
              انتشار کمپین
            </button>
          ) : null}
          {canCancel ? (
            <button
              type="button"
              onClick={() => {
                setCancelOpen(true);
                setCancelError(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
            >
              <XCircle className="h-4 w-4" />
              لغو کمپین
            </button>
          ) : null}
        </div>
      </header>

      {/* Progress */}
      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex items-center gap-2 text-slate-700">
            <Target className="h-4 w-4 text-violet-500" />
            <span className="font-semibold">{formatToman(campaign.raisedToman)}</span>
            <span className="text-slate-400">از {formatToman(campaign.goalToman)}</span>
          </div>
          <span className="text-xs font-semibold text-violet-600">
            {progress.toLocaleString("fa-IR", { maximumFractionDigits: 0 })}٪
          </span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-violet-500 transition-all"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          {/* Tiers */}
          {campaign.tiers && campaign.tiers.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">تی‌رها</h2>
              <div className="divide-y divide-slate-100">
                {campaign.tiers.map((tier) => (
                  <div key={tier.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-800">
                        {tier.titleFa}
                        {tier.isFeatured ? (
                          <span className="ms-2 text-[11px] font-semibold text-violet-600">ویژه</span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {formatNumberFa(tier.backersCount)} حامی
                        {tier.limitCount ? ` · محدود به ${formatNumberFa(tier.limitCount)}` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">
                      {formatToman(tier.priceToman)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Stretch goals */}
          {campaign.stretchGoals && campaign.stretchGoals.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">اهداف کمکی (Stretch Goals)</h2>
              <div className="divide-y divide-slate-100">
                {campaign.stretchGoals.map((goal) => (
                  <div key={goal.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="text-sm text-slate-700">{goal.titleFa}</div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs tabular-nums text-slate-500">{formatToman(goal.amountToman)}</span>
                      {goal.isUnlocked ? (
                        <Badge tone="green">باز شد</Badge>
                      ) : (
                        <Badge tone="slate">بسته</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* FAQs */}
          {campaign.faqs && campaign.faqs.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">سوالات متداول</h2>
              <div className="space-y-3">
                {campaign.faqs.map((faq) => (
                  <div key={faq.id} className="rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2.5">
                    <div className="text-sm font-medium text-slate-800">{faq.questionFa}</div>
                    <div className="mt-1 text-xs text-slate-500">{faq.answerFa}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Updates */}
          {campaign.updates && campaign.updates.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">آپدیت‌ها</h2>
              <div className="space-y-2">
                {campaign.updates.map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2.5">
                    <div className="text-sm text-slate-700">{u.titleFa}</div>
                    <div className="flex items-center gap-2">
                      {u.isBackersOnly ? <Badge tone="violet">فقط حامیان</Badge> : null}
                      <span className="text-[11px] text-slate-400">{formatDateFa(u.publishedAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {campaign.risksFa ? (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <h2 className="mb-1 text-sm font-bold text-amber-800">ریسک‌ها</h2>
              <p className="text-xs leading-6 text-amber-700">{campaign.risksFa}</p>
            </section>
          ) : null}
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">ناشر و محصول</h2>
            <div className="space-y-1 text-sm">
              <div className="text-slate-800">{campaign.publisher?.nameFa ?? "—"}</div>
              <div className="text-slate-600">{campaign.product?.titleFa ?? "—"}</div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">اطلاعات مالی</h2>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-500">
                <dt>قیمت پایه</dt>
                <dd className="tabular-nums text-slate-800">{formatToman(campaign.basePriceToman)}</dd>
              </div>
              {campaign.earlyBirdPriceToman ? (
                <div className="flex justify-between text-slate-500">
                  <dt>قیمت زودهنگام</dt>
                  <dd className="tabular-nums text-emerald-600">{formatToman(campaign.earlyBirdPriceToman)}</dd>
                </div>
              ) : null}
              {campaign.minimumOrder ? (
                <div className="flex justify-between text-slate-500">
                  <dt>حداقل سفارش</dt>
                  <dd className="tabular-nums text-slate-800">{formatNumberFa(campaign.minimumOrder)}</dd>
                </div>
              ) : null}
              {campaign.maximumCapacity ? (
                <div className="flex justify-between text-slate-500">
                  <dt>ظرفیت</dt>
                  <dd className="tabular-nums text-slate-800">{formatNumberFa(campaign.maximumCapacity)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between text-slate-500">
                <dt>پرداخت اقساطی</dt>
                <dd>{campaign.installmentSupported ? "بله" : "خیر"}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">زمان‌بندی</h2>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-500">
                <dt>شروع</dt>
                <dd>{formatDateFa(campaign.startDate)}</dd>
              </div>
              <div className="flex justify-between text-slate-500">
                <dt>پایان</dt>
                <dd>{formatDateFa(campaign.endDate)}</dd>
              </div>
              <div className="flex justify-between text-slate-500">
                <dt>تحویل تخمینی</dt>
                <dd>{formatDateFa(campaign.estimatedDelivery)}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => !cancelBusy && setCancelOpen(false)}
        title="لغو کمپین"
      >
        <div className="space-y-3 text-sm">
          <p className="text-slate-600">
            آیا از لغو کمپین «{campaign.titleFa}» اطمینان دارید؟ وضعیت آن
            <span className="mx-1 font-semibold text-slate-800">لغو شده</span>
            می‌شود و دیگر در فروشگاه نمایش داده نمی‌شود. سفارش‌های ثبت‌شده
            دست‌نخورده می‌مانند.
          </p>
          {cancelError ? <ErrorBox message={cancelError} /> : null}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={cancelBusy}
              onClick={() => setCancelOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={cancelBusy}
              onClick={cancel}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
            >
              {cancelBusy ? "در حال لغو…" : "لغو کمپین"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
