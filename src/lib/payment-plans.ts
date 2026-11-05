'use client';

import { useEffect, useState } from 'react';
import type { InstallmentPlanConfig } from '../types';
import { AUTH_CHANGED_EVENT, readStoredAccessToken } from '../context/AuthContext';

/**
 * The BACKEND is the only source of truth for installment plans.
 *
 * Product/campaign payloads ship their own "display" plan objects with made-up
 * ids (`plan_scythe_3stage`, `plan_3stage_kickstarter`) and percentage stages,
 * but the API prices an order from the `payment_plans` table: real ids (UUID)
 * and an EQUAL split of the total (see InstallmentsService.splitAmount). Sending
 * a payload id used to make every installment order fail validation
 * ("طرح پرداخت اقساطی نامعتبر است") and showing percentage stages promised
 * amounts the schedule never contained.
 *
 * So every picker in the store is fed by `/api/payment-plans` and the plan id
 * that travels in the cart is the real backend id.
 */
export interface PublicPaymentPlan {
  cashbackEnabled?: boolean;
  id: string;
  slug?: string;
  nameFa: string;
  installmentCount: number;
  interestRatePercent: number;
  fixedFeeToman?: number;
  descriptionFa?: string;
}

/** Local-only marker for "no plan" (cash). Never sent to the backend. */
export const CASH_PLAN_ID = '__cash__';

function toNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalizePlan(raw: unknown): PublicPaymentPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id ? r.id : typeof r.slug === 'string' ? r.slug : '';
  if (!id) return null;
  const count = Math.max(1, Math.round(toNumber(r.installmentCount)));
  return {
    id,
    slug: typeof r.slug === 'string' && r.slug ? r.slug : undefined,
    nameFa:
      typeof r.nameFa === 'string' && r.nameFa
        ? r.nameFa
        : count > 1
          ? `پرداخت ${count} قسطی`
          : 'پرداخت نقدی',
    installmentCount: count,
    cashbackEnabled: r.cashbackEnabled !== false,
    interestRatePercent: toNumber(r.interestRatePercent),
    fixedFeeToman: r.fixedFeeToman == null ? undefined : toNumber(r.fixedFeeToman),
    descriptionFa:
      typeof r.descriptionFa === 'string' && r.descriptionFa ? r.descriptionFa : undefined,
  };
}

// Cached in-memory with a 60s TTL so newly-activated plans propagate to open
// tabs, while avoiding redundant round-trips. An EMPTY answer is never cached.
let cache: PublicPaymentPlan[] | null = null;
let cacheFetchedAt = 0;
const PLANS_CACHE_TTL_MS = 60_000;
let inflight: Promise<PublicPaymentPlan[]> | null = null;

/**
 * Forward the session token when one exists. The plan catalog itself is public
 * (guests can view plans), but sending the token lets the backend identify
 * authenticated callers when needed.
 */
function authHeader(): Record<string, string> | undefined {
  const token = readStoredAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

/** Drop the memoized catalog so the next read is fresh. */
export function invalidatePaymentPlans(): void {
  cache = null;
  cacheFetchedAt = 0;
  inflight = null;
}

export function fetchPaymentPlans(): Promise<PublicPaymentPlan[]> {
  const isFresh = cache !== null && Date.now() - cacheFetchedAt < PLANS_CACHE_TTL_MS;
  if (isFresh && cache) return Promise.resolve(cache);
  if (!inflight) {
    inflight = fetch('/api/payment-plans', { headers: authHeader() })
      .then((res) => res.json())
      .then((body: unknown) => {
        const data = (body as { data?: unknown } | null)?.data;
        const list = Array.isArray(data)
          ? data.map(normalizePlan).filter((p): p is PublicPaymentPlan => p !== null)
          : [];
        if (list.length > 0) {
          cache = list;
          cacheFetchedAt = Date.now();
        }
        return list.length > 0 ? list : (cache ?? []);
      })
      .catch(() => cache ?? ([] as PublicPaymentPlan[]))
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** React state wrapper so views re-render once the real plans arrive. */
export function usePaymentPlans(): { plans: PublicPaymentPlan[]; loading: boolean } {
  const [plans, setPlans] = useState<PublicPaymentPlan[]>(cache ?? []);
  const [loading, setLoading] = useState(cache === null);

  useEffect(() => {
    let alive = true;

    // Sign-in/sign-out: the catalog is per-session, so re-read it as soon as the
    // token appears or disappears.
    const onAuthChanged = () => {
      invalidatePaymentPlans();
      fetchPaymentPlans().then((list) => {
        if (!alive) return;
        setPlans(list);
        setLoading(false);
      });
    };
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);

    if (cache) {
      setPlans(cache);
      setLoading(false);
    } else {
      fetchPaymentPlans().then((list) => {
        if (!alive) return;
        setPlans(list);
        setLoading(false);
      });
    }

    return () => {
      alive = false;
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, []);

  return { plans, loading };
}

/** The cash option — always available, never needs a backend plan id. */
export function cashPlan(): InstallmentPlanConfig {
  return {
    id: CASH_PLAN_ID,
    title: 'پرداخت نقدی',
    installmentCount: 1,
    interestRatePercent: 0,
    fixedFeeToman: 0,
    descriptionFa: 'تسویه کامل هنگام ثبت سفارش',
    badgeText: 'نقدی',
    stages: [
      {
        stageNumber: 1,
        stageName: 'پرداخت نقدی',
        percentage: 100,
        dueDateDescription: 'هنگام ثبت سفارش',
        isCurrentStage: true,
      },
    ],
  };
}

/** A real backend plan turned into the store's picker shape. */
export function planToConfig(plan: PublicPaymentPlan): InstallmentPlanConfig {
  const count = Math.max(1, plan.installmentCount);
  return {
    id: plan.id,
    title: plan.nameFa,
    cashbackEnabled: plan.cashbackEnabled !== false,
    installmentCount: count,
    interestRatePercent: plan.interestRatePercent,
    fixedFeeToman: plan.fixedFeeToman,
    descriptionFa:
      plan.descriptionFa ||
      (count > 1 ? `پرداخت در ${count} قسط مساوی` : 'تسویه کامل هنگام ثبت سفارش'),
    badgeText: count > 1 ? 'اقساط' : 'نقدی',
    stages: Array.from({ length: count }, (_, i) => ({
      stageNumber: i + 1,
      stageName: i === 0 ? 'پیش‌پرداخت' : `قسط ${i + 1}`,
      percentage: 100 / count,
      dueDateDescription:
        i === 0 ? 'امروز هنگام ثبت سفارش' : `${i * 30} روز بعد`,
      isCurrentStage: i === 0,
    })),
  };
}

/** Cash + every backend installment plan, ready for the plan pickers. */
export function buildPlanCatalog(plans: PublicPaymentPlan[]): InstallmentPlanConfig[] {
  const installments = plans
    .filter((p) => p.installmentCount > 1)
    .sort((a, b) => a.installmentCount - b.installmentCount)
    .map(planToConfig);
  return [cashPlan(), ...installments];
}

/**
 * Map a plan chosen on a product/campaign page onto a REAL backend plan.
 *
 * Resolution order: exact id → slug → unique installment count. The count
 * fallback keeps carts persisted in localStorage (or plans embedded in a
 * product payload) working: their ids are display-only, but their count is
 * meaningful. Returns null for cash (no plan needed) or when the backend has
 * no matching plan — checkout refuses to submit in that case.
 */
export function resolveBackendPlan(
  plan: InstallmentPlanConfig | undefined | null,
  plans: PublicPaymentPlan[],
): PublicPaymentPlan | null {
  if (!plan) return null;
  const count = Math.max(1, Math.round(plan.installmentCount || 1));
  if (count <= 1 || plan.id === CASH_PLAN_ID) return null;
  const sameCount = plans.filter((p) => p.installmentCount === count);
  return (
    plans.find((p) => p.id === plan.id) ??
    (plan.id ? plans.find((p) => p.slug === plan.id) : undefined) ??
    (sameCount.length === 1 ? sameCount[0] : undefined) ??
    null
  );
}
