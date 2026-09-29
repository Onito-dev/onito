/**
 * Storefront seed — publishes the store's real catalog into the backend:
 *
 *   mockVendors  → publishers  (payload = store Vendor shape)
 *   mockGames    → products    (payload = store BoardGame shape)
 *   mockCampaigns→ campaigns   (payload = store KickstarterCampaign shape)
 *
 * The payload column carries the store's rich storefront shape verbatim (with
 * cross-references rewritten to the backend ids) so the public catalog
 * endpoints can return objects the store frontend can render directly, and
 * checkout can create REAL backend orders against these product ids.
 *
 * Run AFTER `npm run db:seed:demo` (which wipes products/campaigns):
 *   cd apps/backend && npx tsx prisma/seed.store.ts
 *
 * Idempotent — upserts by slug so product ids stay stable across re-runs and
 * existing orders keep referencing them.
 */
import { PrismaClient } from "@prisma/client";
import { mockVendors, mockGames, mockCampaigns } from "../../../src/data/mockData";

const prisma = new PrismaClient();

/** BigInt helper — Prisma BigInt columns need bigint values. */
const T = (n: number) => BigInt(n);

async function main() {
  const vendorBySlug = new Map<string, (typeof mockVendors)[number]>();
  const publisherBySlug = new Map<string, string>();
  const publisherPayload = new Map<string, Record<string, unknown>>();

  // ── 1) Publishers (from the store's vendors) ─────────────────────────
  for (const vendor of mockVendors) {
    const publisher = await prisma.publisher.upsert({
      where: { slug: vendor.slug },
      create: {
        slug: vendor.slug,
        nameFa: vendor.nameFa,
        nameEn: vendor.nameEn,
        logoUrl: vendor.logo,
        bannerUrl: vendor.banner,
        descriptionFa: vendor.descriptionFa,
        website: vendor.website,
        city: vendor.city,
        isVerified: vendor.verified,
        status: "active",
        sharePercent: 25,
        // The storefront reads the store's card info from these columns, so the
        // seed has to fill every one of them (the sheba used to be left behind
        // in the payload only).
        bankCardNumber: vendor.bankCardInfo?.cardNumber?.replace(/\D/g, "") || null,
        bankSheba: vendor.bankCardInfo?.shebaNumber || null,
        bankAccountHolder: vendor.bankCardInfo?.accountHolderName || null,
        payload: {},
      },
      update: {
        nameFa: vendor.nameFa,
        nameEn: vendor.nameEn,
        logoUrl: vendor.logo,
        bannerUrl: vendor.banner,
        descriptionFa: vendor.descriptionFa,
        website: vendor.website,
        city: vendor.city,
        isVerified: vendor.verified,
        status: "active",
        payload: {},
      },
    });
    vendorBySlug.set(vendor.slug, vendor);
    publisherBySlug.set(vendor.slug, publisher.id);
    publisherPayload.set(vendor.slug, { ...vendor, id: publisher.id });
    await prisma.publisher.update({
      where: { id: publisher.id },
      data: { payload: publisherPayload.get(vendor.slug)! },
    });
  }

  // ── 2) Products (from the store's games) ─────────────────────────────
  const productBySlug = new Map<string, string>();
  const gamePayload = new Map<string, Record<string, unknown>>();

  for (const game of mockGames) {
    const vendor = mockVendors.find((v) => v.id === game.vendorId);
    const publisherId = vendor ? publisherBySlug.get(vendor.slug) : undefined;
    if (!publisherId) continue;

    const base = {
      slug: game.slug,
      publisherId,
      titleFa: game.titleFa,
      titleEn: game.titleEn,
      productType: game.isKickstarter ? ("kickstarter" as const) : ("regular" as const),
      status: "active" as const,
      priceToman: T(game.priceToman),
      originalPriceToman: game.originalPriceToman ? T(game.originalPriceToman) : null,
      minPlayers: game.minPlayers,
      maxPlayers: game.maxPlayers,
      bestPlayerCount: game.bestPlayerCount,
      minPlaytimeMin: game.minPlaytime,
      maxPlaytimeMin: game.maxPlaytime,
      minAge: game.minAge,
      complexityWeight: game.complexityWeight,
      boxLengthMm: game.boxDimensions?.lengthMm ?? null,
      boxWidthMm: game.boxDimensions?.widthMm ?? null,
      boxHeightMm: game.boxDimensions?.heightMm ?? null,
      weightGrams: game.boxDimensions?.weightGrams ?? null,
      bggId: game.bggId ? T(game.bggId) : null,
      bggRank: game.bggRank ?? null,
      rating: game.rating,
      reviewsCount: game.reviewsCount,
      shortDescriptionFa: game.shortDescriptionFa,
      descriptionFa: game.descriptionFa,
      featuresFa: game.featuresFa ?? [],
      contentsListFa: game.contentsListFa ?? [],
      coverUrl: game.images?.cover,
      galleryUrls: game.images?.gallery ?? [],
      installmentSupported: !!game.installmentSupported,
    };

    const product = await prisma.product.upsert({
      where: { slug: game.slug },
      create: { ...base, payload: {} },
      update: { ...base, payload: {} },
    });

    productBySlug.set(game.slug, product.id);
    gamePayload.set(game.slug, {
      ...game,
      id: product.id,
      vendorId: publisherId,
      vendor: publisherPayload.get(vendor.slug),
    });
  }

  // ── 3) Campaigns (from the store's kickstarter campaigns) ────────────
  const campaignBySlug = new Map<string, string>();

  for (const campaign of mockCampaigns) {
    const vendor = mockVendors.find((v) => v.id === campaign.vendorId);
    const publisherId = vendor ? publisherBySlug.get(vendor.slug) : undefined;
    const game = mockGames.find((g) => g.id === campaign.gameId);
    const productId = game ? productBySlug.get(game.slug) : undefined;
    if (!publisherId || !productId) continue;

    const c = await prisma.campaign.upsert({
      where: { slug: campaign.slug },
      create: {
        slug: campaign.slug,
        publisherId,
        productId,
        titleFa: campaign.titleFa,
        titleEn: campaign.titleEn,
        summaryFa: campaign.summaryFa,
        storyFa: campaign.storyFa,
        heroBannerUrl: campaign.heroBanner,
        goalToman: T(campaign.goalToman ?? 0),
        raisedToman: T(campaign.raisedToman ?? 0),
        basePriceToman: T(campaign.basePriceToman ?? 0),
        minimumOrder: campaign.minimumOrder ?? 1,
        startDate: campaign.startDate ? new Date(campaign.startDate) : null,
        endDate: campaign.endDate ? new Date(campaign.endDate) : null,
        status: campaign.status === "active" ? "active" : "scheduled",
        installmentSupported: !!campaign.installmentSupported,
        payload: {},
      },
      update: {
        titleFa: campaign.titleFa,
        titleEn: campaign.titleEn,
        summaryFa: campaign.summaryFa,
        status: campaign.status === "active" ? "active" : "scheduled",
        payload: {},
      },
    });
    campaignBySlug.set(campaign.slug, c.id);
  }

  // ── 4) Rewrite cross-references and attach final payloads ────────────
  for (const campaign of mockCampaigns) {
    const campaignId = campaignBySlug.get(campaign.slug);
    const game = mockGames.find((g) => g.id === campaign.gameId);
    const productId = game ? productBySlug.get(game.slug) : undefined;
    const vendor = mockVendors.find((v) => v.id === campaign.vendorId);
    const publisherId = vendor ? publisherBySlug.get(vendor.slug) : undefined;
    if (!campaignId || !productId || !publisherId) continue;

    const campaignPayload: Record<string, unknown> = {
      ...campaign,
      id: campaignId,
      gameId: productId,
      vendorId: publisherId,
      game: gamePayload.get(game.slug),
      vendor: publisherPayload.get(vendor.slug),
    };
    await prisma.campaign.update({
      where: { id: campaignId },
      data: { payload: campaignPayload },
    });
  }

  // Every product gets its payload — campaign-linked ones also get the
  // back-reference so the storefront can jump game → campaign.
  const campaignOfGame = new Map<string, string>();
  for (const campaign of mockCampaigns) {
    const campaignId = campaignBySlug.get(campaign.slug);
    if (campaignId) campaignOfGame.set(campaign.gameId, campaignId);
  }
  for (const game of mockGames) {
    const productId = productBySlug.get(game.slug);
    const g = gamePayload.get(game.slug);
    if (!productId || !g) continue;
    const campaignId = campaignOfGame.get(game.id);
    await prisma.product.update({
      where: { id: productId },
      data: { payload: campaignId ? { ...g, campaignId } : g },
    });
  }

  const counts = {
    publishers: await prisma.publisher.count(),
    products: await prisma.product.count(),
    campaigns: await prisma.campaign.count(),
  };
  console.log("Storefront catalog seeded:", JSON.stringify(counts));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
