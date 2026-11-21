/**
 * DEV-ONLY catalog fallback: the repo's own demo fixtures.
 *
 * The storefront has NO catalog of its own — every `/api/*` proxy asks the
 * NestJS backend (`BACKEND_URL`) and an unreachable backend means an empty shop.
 * That is the honest behaviour and it stays that way in a real build, but it
 * also makes the storefront impossible to LOOK at (or review a change to) in a
 * workspace where Postgres + the backend are not running.
 *
 * So when a catalog request fails AND we are not in a production build, the
 * catalog routes serve `src/data/mockData.ts` — the same fixtures
 * `prisma/seed.store.ts` publishes — instead of an empty list. Production never
 * takes this path (`next build`/`next start` set NODE_ENV=production), so a live
 * outage still degrades honestly instead of showing demo products to customers,
 * and every response is flagged `demo: true` so nobody mistakes it for live data.
 *
 * The fixtures are decorated here (never in `mockData.ts`, so the seed and the
 * panels are untouched) with the things this workspace needs to review:
 *  · a test product that carries BOTH a discount and a cashback, so the two
 *    chips and the «سود شما از این خرید» strip have something to show;
 *  · a dev-only cashback rate on the demo products (the seeded ones have none);
 *  · the demo campaign's «روند حدنصاب تولید» copy, which the panels can now edit.
 */
import { mockCampaigns, mockGames, mockVendors } from "../data/mockData";
import type { BoardGame, Vendor } from "../types";
import { normalizeCampaign, normalizeGame, normalizeVendor, type RawRecord } from "./store-shapes";

/** Cashback the demo catalog advertises (the fixtures themselves carry none). */
const DEMO_CASHBACK_PERCENT = 7;

/** True outside a production build — the only place the fixtures may appear. */
export function devCatalogEnabled(): boolean {
  return process.env.NODE_ENV !== "production";
}

/**
 * The pre-order page copy the panels now own. Real demo data has no row for it,
 * so the demo campaign gets a sentence that also explains the rule it sits next
 * to: the numbers stay live, only the wording is a publisher's.
 */
const DEMO_PRODUCTION_TARGET_FA =
  'حدنصاب این بازتولید ۱۵۰ نسخه است: با رسیدن پیش‌ثبت‌نام‌ها به این عدد، قالب‌گیری رزین و چاپ جعبه قطعی می‌شود و سفارش‌ها به‌ترتیب اولویت ارسال می‌شوند.\nاین متن از پنل ادمین/ناشر برای هر بازی قابل ویرایش است.';

/**
 * One extra product for reviewing the money UI. It is derived from the first
 * demo game (so it always has real art, editions and descriptions) and simply
 * re-priced with a discount + a cashback that both look like something.
 */
const DEMO_TEST_GAME: BoardGame = {
  ...mockGames[0],
  id: 'bg_demo_savings_test',
  slug: 'demo-savings-test',
  titleFa: 'بازی تستی: نمایش تخفیف، کش‌بک و کارت سود خرید',
  titleEn: 'Savings Demo Product',
  shortDescriptionFa: 'محصول آزمایشی برای دیدن دو نشان تخفیف/کش‌بک و نوار طلایی «سود شما از این خرید».',
  priceToman: 1250000,
  originalPriceToman: 2000000,
  cashbackPercent: DEMO_CASHBACK_PERCENT,
  paymentGateways: { digipay: 7, torob_pay: 5 },
  inStock: true,
  stockCount: 25,
  isKickstarter: false,
  campaignId: undefined,
  tags: ['تست', 'دمو', 'تخفیف', 'کش‌بک'],
};

/** Demo campaigns, with the production-target copy the panels own. */
export function devCampaigns(): RawRecord[] {
  return mockCampaigns.map((campaign) =>
    normalizeCampaign({
      ...campaign,
      ...(campaign.targetQuotaCount
        ? { productionTargetFa: DEMO_PRODUCTION_TARGET_FA }
        : {}),
    }),
  );
}

/** Demo products, with the vendor embedded and a dev-only cashback rate. */
export function devGames(): RawRecord[] {
  const campaigns = devCampaigns();
  const vendors = mockVendors.map((v) => normalizeVendor(v as unknown as RawRecord));

  return [DEMO_TEST_GAME, ...mockGames].map((game) => {
    const linked = game.campaignId
      ? campaigns.find((c) => c.id === game.campaignId)
      : undefined;
    return normalizeGame(
      {
        ...game,
        // A product with a live campaign is a pre-order in the store: the shop
        // card and the detail page both read this off the product.
        ...(linked
          ? { preorderCampaign: { id: linked.id, slug: linked.slug, titleFa: linked.titleFa } }
          : {}),
        cashbackPercent: game.cashbackPercent ?? DEMO_CASHBACK_PERCENT,
      },
      vendors,
    );
  });
}

export function devGame(slug: string): RawRecord | undefined {
  return devGames().find((g) => g.slug === slug || g.id === slug);
}

export function devCampaign(slug: string): RawRecord | undefined {
  return devCampaigns().find((c) => c.slug === slug || c.id === slug);
}

/**
 * Demo add-ons for a product. The fixtures keep them on the PRODUCT (Blood
 * Rage) or, when they are campaign extras, on the linked CAMPAIGN — the
 * pre-order page asks for them by product id, so both are checked.
 */
export function devAddonsForProduct(idOrSlug: string): RawRecord[] {
  const game = devGame(idOrSlug);
  const own = (game?.availableAddons ?? []) as RawRecord[];
  if (own.length) return own;
  const gameId = String(game?.id ?? idOrSlug);
  const linked = devCampaigns().find(
    (c) => c.gameId === gameId || c.productId === gameId || c.slug === idOrSlug,
  );
  return (linked?.availableAddons ?? []) as RawRecord[];
}

export function devVendors(): RawRecord[] {
  return (mockVendors as Vendor[]).map((v) => normalizeVendor(v as unknown as RawRecord));
}

/** A demo publisher with its own games and campaigns, for `/api/vendors/:id`. */
export function devVendor(id: string): RawRecord | undefined {
  const vendor = devVendors().find((v) => v.slug === id || v.id === id);
  if (!vendor) return undefined;
  return {
    ...vendor,
    games: devGames().filter((g) => g.vendorId === vendor.id),
    campaigns: devCampaigns().filter((c) => c.vendorId === vendor.id),
  };
}
