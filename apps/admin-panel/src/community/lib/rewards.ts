export const rewardActivityKinds = ['order', 'review', 'table'] as const;
export type RewardActivityKind = typeof rewardActivityKinds[number];

export const rewardActivityLabels: Record<RewardActivityKind, string> = {
  order: 'سفارش پرداخت‌شده',
  review: 'نظر تأییدشده',
  table: 'میز گروهی پایان‌یافته',
};

export const rewardActivityDetails: Record<RewardActivityKind, string> = {
  order: 'سفارش دارای کالا که کامل پرداخت شده و لغو یا مرجوع نشده است.',
  review: 'نظر محصول پس از تأیید در فروشگاه.',
  table: 'میز آنلاین با حداقل دو بازیکن دارای حساب و پنج دقیقه بازی فعال.',
};

export type RewardCriterion = { kind: RewardActivityKind; target: number };
export type RewardDiscount = {
  kind: 'percentage' | 'fixed';
  value: number;
  minPurchaseToman: number | null;
  maxDiscountToman: number | null;
};

export type RewardInput = {
  title: string;
  description: string;
  publisherId?: string | null;
  criteria: RewardCriterion[];
  discount: RewardDiscount | null;
  reportEnabled: boolean;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
};

export type RewardDefinition = RewardInput & {
  id: string;
  publisherId: string | null;
  publisherName: string | null;
  claimCount: number;
  usedCount: number;
  siteManaged?: boolean;
};

export type RewardCoupon = { code: string; used: boolean };
export type RewardMedal = {
  id: string;
  title: string;
  description: string;
  publisherName: string | null;
  criteria: Array<RewardCriterion & { count: number }>;
  earned: boolean;
  discount: RewardDiscount | null;
  coupon: RewardCoupon | null;
  reportEnabled: boolean;
  available: boolean;
  endsAt: string | null;
  publisherGold?: { reason: string; awardedAt: string; artwork: 'bamboo-games' | null };
  siteManaged?: boolean;
  artwork?: 'bamboo-first-purchase';
};

export type RewardActivity = { id: string; kind: RewardActivityKind; title: string; at: string };
export type RewardDashboard = { medals: RewardMedal[]; activity: RewardActivity[] };

export type RewardReport = {
  truncated: boolean;
  rows: Array<{ title: string; finishedAt: string; minutes: number; players: number; score: number; winner: boolean }>;
};

export type RewardRequest = <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;
