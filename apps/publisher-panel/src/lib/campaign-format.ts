import type { Tone } from "@/lib/format";

interface StatusMeta {
  label: string;
  tone: Tone;
}

export const CAMPAIGN_STATUS: Record<string, StatusMeta> = {
  draft: { label: "پیش‌نویس", tone: "slate" },
  scheduled: { label: "زمان‌بندی شده", tone: "blue" },
  active: { label: "فعال", tone: "green" },
  successfully_funded: { label: "با موفقیت جمع شد", tone: "green" },
  ended: { label: "پایان یافت", tone: "slate" },
  failed: { label: "ناموفق", tone: "red" },
  cancelled: { label: "لغو شد", tone: "red" },
  fulfilled: { label: "تحویل داده شد", tone: "violet" },
};

export function statusMeta(
  map: Record<string, StatusMeta>,
  key: string | null | undefined
): StatusMeta {
  if (!key) return { label: "—", tone: "slate" };
  return map[key] ?? { label: key, tone: "slate" };
}
