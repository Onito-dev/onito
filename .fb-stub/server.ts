/**
 * TEMPORARY local stub backend for design review only (deleted afterwards).
 *
 * The storefront proxies its catalog through `/api/*` Next.js route handlers
 * that call a NestJS backend. No Postgres is running in this workspace, so this
 * stub answers those backend calls with the repo's own mock data and lets the
 * real UI render with content.
 *
 * Run:  node <tsx> .fb-stub/server.ts
 */
import { createServer } from "node:http";
import { mockGames, mockVendors, mockCampaigns } from "../src/data/mockData";

const PORT = Number(process.env.STUB_PORT ?? 4321);

const games = mockGames as unknown as Array<Record<string, unknown>>;
const vendors = mockVendors as unknown as Array<Record<string, unknown>>;
const campaigns = mockCampaigns as unknown as Array<Record<string, unknown>>;

const shippingMethods = [
  { id: "ship_post", name: "پست پیشتاز", nameFa: "پست پیشتاز", priceToman: 85000, costToman: 85000, estimatedDays: 3, description: "۳ تا ۵ روز کاری", isActive: true },
  { id: "ship_tipax", name: "تیپاکس", nameFa: "تیپاکس", priceToman: 145000, costToman: 145000, estimatedDays: 2, description: "۱ تا ۲ روز کاری", isActive: true },
  { id: "ship_pickup", name: "تحویل حضوری", nameFa: "تحویل حضوری", priceToman: 0, costToman: 0, estimatedDays: 1, description: "در دفتر اونیتو", isActive: true },
];

const paymentPlans = [
  { id: "plan_cash", title: "پرداخت نقدی", installmentCount: 1, interestRatePercent: 0, fixedFeeToman: 0, descriptionFa: "پرداخت کامل امروز", stages: [] },
  { id: "plan_3", title: "سه قسطه", installmentCount: 3, interestRatePercent: 2, fixedFeeToman: 0, descriptionFa: "۳۰٪ امروز، باقی در دو قسط", badgeText: "پرطرفدار", stages: [
    { stageNumber: 1, stageName: "پیش‌پرداخت", percentage: 30, dueOffsetDays: 0, dueDateDescription: "امروز" },
    { stageNumber: 2, stageName: "قسط دوم", percentage: 35, dueOffsetDays: 30, dueDateDescription: "۳۰ روز بعد" },
    { stageNumber: 3, stageName: "قسط سوم", percentage: 35, dueOffsetDays: 60, dueDateDescription: "۶۰ روز بعد" },
  ] },
];

function json(res: import("node:http").ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(payload) });
  res.end(payload);
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const path = decodeURIComponent(url.pathname);
  const parts = path.split("/").filter(Boolean);
  const last = parts[parts.length - 1] ?? "";

  if (path === "/api/v1/catalog/products") return json(res, 200, { success: true, count: games.length, data: games });
  if (path.startsWith("/api/v1/catalog/products/")) {
    const game = games.find((g) => g.slug === last || g.id === last);
    return game ? json(res, 200, { success: true, data: game }) : json(res, 404, { success: false, message: "not found" });
  }
  if (path === "/api/v1/catalog/publishers") return json(res, 200, { success: true, count: vendors.length, data: vendors });
  if (path.startsWith("/api/v1/catalog/publishers/")) {
    const vendor = vendors.find((v) => v.id === last || v.slug === last);
    return vendor ? json(res, 200, { success: true, data: vendor }) : json(res, 404, { success: false, message: "not found" });
  }
  if (path === "/api/v1/catalog/campaigns") return json(res, 200, { success: true, count: campaigns.length, data: campaigns });
  if (path.startsWith("/api/v1/catalog/campaigns/")) {
    const campaign = campaigns.find((c) => c.slug === last || c.id === last);
    return campaign ? json(res, 200, { success: true, data: campaign }) : json(res, 404, { success: false, message: "not found" });
  }
  if (path === "/api/v1/shipping/methods/public") return json(res, 200, { success: true, data: shippingMethods });
  if (path === "/api/v1/payment-plans") return json(res, 200, { success: true, data: paymentPlans });
  if (path === "/api/v1/orders/my") return json(res, 200, { success: true, data: [] });
  if (path === "/api/v1/coupons/validate") return json(res, 200, { success: true, data: { valid: false } });

  return json(res, 404, { success: false, message: `stub: no route for ${path}` });
}).listen(PORT, "127.0.0.1", () => console.log(`[stub] listening on http://127.0.0.1:${PORT}`));
