export type Tone = "green" | "amber" | "red" | "blue" | "violet" | "slate";

export function formatToman(value: number | null | undefined): string {
  return `${new Intl.NumberFormat("fa-IR").format(value ?? 0)} تومان`;
}

export function formatNumberFa(value: number | null | undefined): string {
  return new Intl.NumberFormat("fa-IR").format(value ?? 0);
}

export function formatDateFa(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("fa-IR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

interface StatusMeta {
  label: string;
  tone: Tone;
}

export const PAYMENT_STATUS: Record<string, StatusMeta> = {
  // Order-level payment statuses
  pending: { label: "در انتظار پرداخت", tone: "amber" },
  pending_receipt: { label: "در انتظار رسید", tone: "amber" },
  receipt_uploaded: { label: "رسید ثبت شد", tone: "blue" },
  under_review: { label: "در حال بررسی", tone: "blue" },
  verified_paid: { label: "تایید شده", tone: "green" },
  paid: { label: "پرداخت شده", tone: "green" },
  partially_paid: { label: "پرداخت جزئی", tone: "blue" },
  rejected: { label: "رد شده", tone: "red" },
  refunded: { label: "برگشت وجه", tone: "red" },
  partially_refunded: { label: "برگشت جزئی", tone: "amber" },
  cancelled: { label: "لغو شده", tone: "slate" },
  // Payment-record level statuses
  succeeded: { label: "موفق", tone: "green" },
  failed: { label: "ناموفق", tone: "red" },
};

export const ORDER_STATUS: Record<string, StatusMeta> = {
  pending_payment: { label: "انتظار پرداخت", tone: "amber" },
  in_review: { label: "در بررسی", tone: "blue" },
  processing: { label: "در حال پردازش", tone: "blue" },
  preparing: { label: "آماده‌سازی", tone: "violet" },
  ready_to_ship: { label: "آماده ارسال", tone: "violet" },
  shipped: { label: "ارسال شد", tone: "green" },
  delivered: { label: "تحویل شد", tone: "green" },
  completed: { label: "تکمیل شد", tone: "green" },
  cancelled: { label: "لغو شد", tone: "red" },
  refunded: { label: "مرجوع شد", tone: "red" },
  partially_refunded: { label: "مرجوع جزئی", tone: "amber" },
};

export const CAMPAIGN_STATUS: Record<string, StatusMeta> = {
  draft: { label: "پیش‌نویس", tone: "slate" },
  scheduled: { label: "زمان‌بندی‌شده", tone: "amber" },
  active: { label: "فعال", tone: "green" },
  successfully_funded: { label: "با موفقیت تأمین شد", tone: "green" },
  ended: { label: "پایان‌یافته", tone: "blue" },
  failed: { label: "ناموفق", tone: "red" },
  cancelled: { label: "لغوشده", tone: "red" },
  fulfilled: { label: "تحویل‌شده", tone: "violet" },
};

export const PRODUCT_STATUS: Record<string, StatusMeta> = {
  draft: { label: "پیش‌نویس", tone: "slate" },
  active: { label: "فعال", tone: "green" },
  archived: { label: "بایگانی", tone: "red" },
};

export const PRODUCT_TYPE: Record<string, StatusMeta> = {
  regular: { label: "معمولی", tone: "slate" },
  pre_order: { label: "پیش‌خرید", tone: "blue" },
  kickstarter: { label: "کیک‌استارتر", tone: "violet" },
  coming_soon: { label: "به‌زودی", tone: "amber" },
  out_of_stock: { label: "ناموجود", tone: "red" },
};

export const SETTLEMENT_STATUS: Record<string, StatusMeta> = {
  draft: { label: "پیش‌نویس", tone: "slate" },
  pending: { label: "در انتظار", tone: "amber" },
  approved: { label: "تایید شده", tone: "blue" },
  paid: { label: "پرداخت شد", tone: "green" },
  cancelled: { label: "لغو شد", tone: "red" },
};

export const PAYMENT_METHOD: Record<string, string> = {
  online_gateway: "درگاه آنلاین",
  card_to_card: "کارت‌به‌کارت",
  wallet: "کیف پول",
  manual: "دستی",
};

export function statusMeta(
  map: Record<string, StatusMeta>,
  key: string | null | undefined
): StatusMeta {
  if (!key) return { label: "—", tone: "slate" };
  return map[key] ?? { label: key, tone: "slate" };
}
