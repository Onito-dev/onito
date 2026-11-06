/** Shared by the storefront and operator panels; no runtime dependencies. */
export interface ShipmentTracking {
  id: string;
  orderId: string;
  methodId?: string | null;
  carrier?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  status: "pending" | "shipped" | "in_transit" | "delivered" | "returned";
  method?: { nameFa: string; carrier?: string | null } | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
}

export const SHIPMENT_STATUSES = {
  pending: "در انتظار ارسال",
  shipped: "ارسال شده",
  in_transit: "در مسیر تحویل",
  delivered: "تحویل شده",
  returned: "برگشت خورده",
} as const;

export const SHIPPING_CARRIERS = [
  { value: "post", label: "پست" },
  { value: "chapar", label: "چاپار" },
  { value: "tipax", label: "تیپاکس" },
  { value: "other", label: "سایر شرکت‌ها" },
] as const;

export function normalizeTrackingNumber(value: string): string {
  return value.trim().replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
}

export function resolveShippingCarrier(value?: string | null): string {
  const name = (value ?? "").trim().toLowerCase();
  if (/chapar|چاپار/.test(name)) return "chapar";
  if (/tipax|تیپاکس/.test(name)) return "tipax";
  if (/post|پست/.test(name)) return "post";
  return name || "other";
}

export function shippingCarrierLabel(value?: string | null): string {
  return SHIPPING_CARRIERS.find((c) => c.value === resolveShippingCarrier(value))?.label || value || "شرکت ارسال";
}

export function safeTrackingUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { /* Invalid links are never rendered. */ }
  return undefined;
}

/** Public tracking portals. Codes can be copied and pasted into their forms. */
export function shipmentTrackingUrl(carrier?: string | null, customUrl?: string | null): string | undefined {
  const portals: Record<string, string> = {
    post: "https://tracking.post.ir/",
    chapar: "https://www.chaparnet.com/track",
    tipax: "https://tipaxco.com/tracking",
  };
  const key = resolveShippingCarrier(carrier);
  return Object.hasOwn(portals, key) ? portals[key] : safeTrackingUrl(customUrl);
}

/** General products share one shipment; custom-shipping products form their own group. */
export function groupShippingLines<T, M extends { productId?: string | null }>(
  lines: T[],
  productId: (line: T) => string,
  methodsFor: (line: T) => M[],
): { key: string; lines: T[]; methods: M[]; separate: boolean }[] {
  const groups = new Map<string, { key: string; lines: T[]; methods: M[]; separate: boolean }>();
  for (const line of lines) {
    const methods = methodsFor(line);
    // Keep unavailable products visible so they cannot silently join a valid group.
    const key = methods.length ? methods[0].productId || "shared" : `unavailable:${productId(line)}`;
    const group = groups.get(key);
    if (group) group.lines.push(line);
    else groups.set(key, { key, lines: [line], methods, separate: Boolean(methods[0]?.productId) });
  }
  return [...groups.values()];
}
