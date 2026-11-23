/**
 * Defensive shape normalizers for the storefront's catalog data.
 *
 * The backend catalog merges each record's `payload` column over the
 * normalized columns, but records imported from WooCommerce (order-history
 * only) have no storefront payload at all — `images`, `vendorId`, numeric
 * specs etc. are missing. The UI (GameCard, GameDetailView, …) assumes the
 * full `BoardGame` shape, so a single malformed row used to crash the whole
 * page ("Cannot read properties of undefined (reading 'cover')").
 *
 * Every list/detail proxy route funnels its backend response through here so
 * the components always receive complete, type-safe objects.
 */

const STR_EMPTY = "";
const NUM_0 = 0;

export function asString(value: unknown, fallback = STR_EMPTY): string {
  return typeof value === "string" ? value : fallback;
}

export function asNumber(value: unknown, fallback = NUM_0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

/** Coerce the nested images object; derive cover/gallery from flat columns. */
function normalizeImages(raw: unknown, coverUrl?: unknown, galleryUrls?: unknown) {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fallbackCover =
    asString(coverUrl) || asString(obj.cover) || "/placeholder-game.svg";
  const gallery = asStringArray(galleryUrls ?? obj.gallery);
  return {
    cover: fallbackCover,
    box3D: asString(obj.box3D) || undefined,
    gallery: gallery.length > 0 ? gallery : [fallbackCover],
    components: asStringArray(obj.components),
  };
}

export type RawRecord = Record<string, unknown>;

/** Coerce the nested boxDimensions object from flat panel-created columns. */
function normalizeBoxDimensions(raw: RawRecord) {
  const obj = (raw.boxDimensions && typeof raw.boxDimensions === "object"
    ? raw.boxDimensions
    : {}) as RawRecord;
  return {
    lengthMm: asNumber(obj.lengthMm ?? raw.boxLengthMm),
    widthMm: asNumber(obj.widthMm ?? raw.boxWidthMm),
    heightMm: asNumber(obj.heightMm ?? raw.boxHeightMm),
    weightGrams: asNumber(obj.weightGrams ?? raw.weightGrams),
  };
}

/**
 * Build the embedded `vendor` object GameDetailView renders from. Prefers a
 * payload/vendor-provided object, else resolves the product's publisher from
 * the publishers list (panel-created rows only carry `publisherId`).
 */
function normalizeGameVendor(raw: RawRecord, publishers?: RawRecord[]): RawRecord | undefined {
  const existing = raw.vendor && typeof raw.vendor === "object" ? (raw.vendor as RawRecord) : undefined;
  if (existing) return normalizeVendor(existing);
  const pubId = asString(raw.vendorId) || asString(raw.publisherId) || "";
  if (!pubId || !publishers?.length) return undefined;
  const match = publishers.find(
    (p) => asString(p.id) === pubId || asString(p.slug) === pubId,
  );
  return match ? normalizeVendor(match) : undefined;
}

/** Coerce any backend product row (imported or full storefront payload). */
export function normalizeGame(raw: RawRecord, publishers?: RawRecord[]): RawRecord {
  const images = normalizeImages(
    raw.images,
    raw.coverUrl,
    raw.galleryUrls,
  );
  const vendor = normalizeGameVendor(raw, publishers);

  // Imported rows keep the publisher in `publisherId`; storefront payloads
  // use `vendorId`. Fall back across both so vendor lookups still work.
  const vendorId =
    asString(raw.vendorId) || asString(raw.publisherId) || undefined;

  // «به‌زودی» is a product KIND, not an availability state: the game is listed
  // in the store to announce it, but it has not been released and must not be
  // sold. The backend exposes the column either at the top level or inside the
  // storefront payload; both are read here so a panel-created row and a legacy
  // payload behave identically.
  const productType = asString(raw.productType);
  const isComingSoon =
    productType === "coming_soon" || asBool(raw.isComingSoon);

  return {
    ...raw,
    id: asString(raw.id),
    slug: asString(raw.slug),
    titleFa: asString(raw.titleFa, "بدون عنوان"),
    titleEn: asString(raw.titleEn) || asString(raw.titleFa, "بدون عنوان"),
    priceToman: asNumber(raw.priceToman),
    originalPriceToman:
      raw.originalPriceToman == null ? undefined : asNumber(raw.originalPriceToman),
    productType:
      productType === "regular" ||
      productType === "pre_order" ||
      productType === "kickstarter" ||
      productType === "coming_soon" ||
      productType === "out_of_stock"
        ? productType
        : undefined,
    isComingSoon,
    // The effective cashback rate the backend advertises (0 when the system is
    // off). Kept as a plain number: every consumer treats `> 0` as "advertise".
    cashbackPercent: asNumber(raw.cashbackPercent),
    inStock: raw.inStock !== undefined ? asBool(raw.inStock) : asString(raw.productType) !== "out_of_stock",
    // `null` means the product is untracked — keep that distinct from 0, which
    // means tracked and sold out.
    stockCount: raw.stockCount == null ? undefined : asNumber(raw.stockCount),
    inventoryTracked:
      raw.inventoryTracked == null ? undefined : asBool(raw.inventoryTracked),
    minPlayers: asNumber(raw.minPlayers),
    maxPlayers: asNumber(raw.maxPlayers),
    bestPlayerCount: asString(raw.bestPlayerCount, "-"),
    recommendedPlayerCount: asString(raw.recommendedPlayerCount, "-"),
    minPlaytime: asNumber(raw.minPlaytimeMin ?? raw.minPlaytime),
    maxPlaytime: asNumber(raw.maxPlaytimeMin ?? raw.maxPlaytime),
    minAge: asNumber(raw.minAge, 1),
    complexityWeight: asNumber(raw.complexityWeight, 1),
    editions: Array.isArray(raw.editions) ? raw.editions : [],
    mechanisms: asStringArray(raw.mechanismNames ?? raw.mechanisms),
    categories: asStringArray(raw.categoryNames ?? raw.categories),
    descriptionFa: asString(raw.descriptionFa) || asString(raw.shortDescriptionFa),
    shortDescriptionFa: asString(raw.shortDescriptionFa),
    featuresFa: asStringArray(raw.featuresFa),
    contentsListFa: asStringArray(raw.contentsListFa),
    images,
    boxDimensions: normalizeBoxDimensions(raw),
    vendorId: vendorId ?? "",
    ...(vendor ? { vendor } : {}),
    rating: asNumber(raw.rating),
    reviewsCount: asNumber(raw.reviewsCount),
    tags: asStringArray(raw.tags),
    installmentSupported: asBool(raw.installmentSupported),
    paymentPlanIds: Array.isArray(raw.paymentPlanIds)
      ? raw.paymentPlanIds.map(String)
      : undefined,
  };
}

/** Coerce any backend publisher row into the store's Vendor shape. */
export function normalizeVendor(raw: RawRecord): RawRecord {
  const logo = (raw.logoUrl !== undefined ? asString(raw.logoUrl) : asString(raw.logo) || asString(raw.coverUrl)) || "/placeholder-publisher.svg";
  const banner = (raw.bannerUrl !== undefined ? asString(raw.bannerUrl) : asString(raw.banner)) || logo;

  return {
    ...raw,
    id: asString(raw.id),
    slug: asString(raw.slug),
    nameFa: asString(raw.nameFa, "ناشر"),
    nameEn: asString(raw.nameEn) || asString(raw.nameFa, "ناشر"),
    logo,
    banner,
    descriptionFa: asString(raw.descriptionFa),
    verified: asBool(raw.verified),
    rating: asNumber(raw.rating),
    gamesCount: asNumber(raw.gamesCount),
    campaignsCount: asNumber(raw.campaignsCount),
    city: asString(raw.city, "-"),
    foundedYear: asNumber(raw.foundedYear),
    // `bankCardInfo` is the storefront shape the public catalog sends. The flat
    // `bankCard*` columns are the normalized fallback, so a row that arrives
    // without the nested object (older/cached backend response) still shows the
    // publisher's real card instead of an empty box.
    bankCardInfo: {
      bankName: asString((raw.bankCardInfo as RawRecord | undefined)?.bankName),
      cardNumber:
        asString((raw.bankCardInfo as RawRecord | undefined)?.cardNumber) ||
        asString(raw.bankCardNumber),
      shebaNumber:
        asString((raw.bankCardInfo as RawRecord | undefined)?.shebaNumber) ||
        asString(raw.bankSheba),
      accountHolderName:
        asString((raw.bankCardInfo as RawRecord | undefined)?.accountHolderName) ||
        asString(raw.bankAccountHolder),
    },
  };
}

/**
 * Coerce any backend campaign row into the store's campaign shape.
 *
 * A pre-order and the product it pre-sells are ONE thing in the store: the
 * campaign page reads the product's price and, unless the publisher uploaded
 * campaign-specific art, the product's images. The public catalog already pins
 * those (it embeds the product as `game` and derives the base price from it);
 * these fallbacks guarantee the same result for a payload-shaped record — an
 * older cached response, or the store's own seed data — so a campaign can never
 * advertise a price the order does not charge or an empty hero image while its
 * product has a cover.
 */
export function normalizeCampaign(raw: RawRecord): RawRecord {
  // The legacy `currentPreordersCount` was a hand-written demo counter that no
  // order flow ever updated; the live tally is `preordersCount`. It is dropped
  // here so no component can read the stale number again.
  const { currentPreordersCount: _staleCounter, ...rawRest } = raw;
  const game =
    raw.game && typeof raw.game === "object"
      ? normalizeGame(raw.game as RawRecord)
      : undefined;
  const gameImages = (game?.images ?? {}) as RawRecord;
  const gameGallery = asStringArray(gameImages.gallery);

  // Empty string, not `undefined`: every consumer renders the hero as an <img>
  // src, and a campaign with no art of its own and no product cover must still
  // render a placeholder instead of a broken image.
  const heroBanner =
    asString(raw.heroBanner) ||
    asString(raw.heroBannerUrl) ||
    asString(gameImages.cover) ||
    "/placeholder-game.svg";

  const ownPrototypes = asStringArray(raw.prototypeImages);
  const ownPrototypeUrls = asStringArray(raw.prototypeUrls);
  const prototypeImages = ownPrototypes.length
    ? ownPrototypes
    : ownPrototypeUrls.length
      ? ownPrototypeUrls
      : gameGallery;

  // The linked product's id — the cart, the order and the coupon engine all
  // key a pre-order line on it.
  const linkedProductId =
    asString(raw.productId) || asString(raw.gameId) || asString(game?.id);
  const basePriceToman = asNumber(raw.basePriceToman) || asNumber(game?.priceToman);
  // The campaign's own pinned rate, falling back to its embedded product — a
  // cached payload from before the pin still advertises the right number.
  const cashbackPercent =
    asNumber(raw.cashbackPercent) || asNumber(game?.cashbackPercent);

  return {
    ...rawRest,
    id: asString(raw.id),
    slug: asString(raw.slug),
    titleFa: asString(raw.titleFa, "کمپین بدون عنوان"),
    titleEn: asString(raw.titleEn) || asString(raw.titleFa, "کمپین بدون عنوان"),
    summaryFa: asString(raw.summaryFa),
    storyFa: asString(raw.storyFa),
    risksFa: asString(raw.risksFa),
    // Panel-created campaigns need not have a legacy payload. The detail page
    // always iterates this list, so missing/null timeline data must be empty.
    productionTimelineFa: Array.isArray(raw.productionTimelineFa)
      ? raw.productionTimelineFa.filter((step) => step && typeof step === "object")
      : [],
    goalToman: asNumber(raw.goalToman),
    raisedToman: asNumber(raw.raisedToman),
    backersCount: asNumber(raw.backersCount),
    // `undefined` (not 0) when the campaign declares no quota, so the UI can
    // tell «no target announced» apart from «target of zero».
    targetQuotaCount:
      raw.targetQuotaCount == null ? undefined : asNumber(raw.targetQuotaCount),
    preordersCount:
      raw.preordersCount == null ? undefined : asNumber(raw.preordersCount),
    quotaReached: raw.quotaReached === true,
    tiers: Array.isArray(raw.tiers)
      ? raw.tiers.filter((tier) => tier && typeof tier === "object").map((tier) => ({
          ...tier,
          includes: asStringArray(tier.includesFa ?? tier.includes),
        }))
      : [],
    stretchGoals: Array.isArray(raw.stretchGoals) ? raw.stretchGoals : [],
    updates: Array.isArray(raw.updates) ? raw.updates : [],
    faqs: Array.isArray(raw.faqs) ? raw.faqs : [],
    heroBanner,
    prototypeImages,
    basePriceToman,
    cashbackPercent,
    ...(linkedProductId ? { productId: linkedProductId, gameId: linkedProductId } : {}),
    // Nested game/vendor, when the payload embeds them, get the same defense.
    ...(game ? { game } : {}),
    ...(raw.vendor && typeof raw.vendor === "object"
      ? { vendor: normalizeVendor(raw.vendor as RawRecord) }
      : {}),
  };
}
