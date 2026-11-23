import { Injectable, NotFoundException } from "@nestjs/common";
import type { Campaign } from "@prisma/client";
import type { CashbackPolicy } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { CashbackService, effectiveCashbackPercent } from "../cashback/cashback.service";
import { DigipayService } from "../digipay/digipay.service";
import { TorobPayService } from "../torob-pay/torob-pay.service";
import { productGatewayPolicy } from "../payments/product-gateway-pricing";

/**
 * Bank name from the card's BIN.
 *
 * Publishers have no `bankName` column — the admin panel only records the card
 * number, the account holder and the sheba. Persian card numbers start with a
 * fixed 6-digit BIN per bank, so the storefront's «نام بانک و صاحب حساب» line
 * can still name the bank instead of rendering an empty value.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CARD_BIN_BANKS: Array<[string, string]> = [
  ["603799", "بانک ملی ایران"],
  ["610433", "بانک ملت"],
  ["621986", "بانک سامان"],
  ["589463", "بانک رفاه کارگران"],
  ["627412", "بانک اقتصاد نوین"],
  ["627353", "بانک تجارت"],
  ["627648", "بانک توسعه صادرات"],
  ["627760", "پست بانک ایران"],
  ["627961", "بانک صنعت و معدن"],
  ["628023", "بانک مسکن"],
  ["636214", "بانک آینده"],
  ["636795", "بانک مرکزی"],
  ["639217", "بانک کشاورزی"],
  ["639347", "بانک پاسارگاد"],
  ["639607", "بانک سرمایه"],
  ["585983", "بانک قرض‌الحسنه مهر ایران"],
  ["502938", "بانک دی"],
  ["505785", "بانک ایران زمین"],
];

/** Latin digits for a card number written with Persian/Arabic-Indic digits. */
function toLatinDigits(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function bankNameFromCard(cardNumber: string): string {
  const digits = toLatinDigits(cardNumber).replace(/\D/g, "");
  if (digits.length < 6) return "";
  // Longest prefix wins, so an 8-digit BIN entry would beat a 6-digit one.
  const match = CARD_BIN_BANKS.filter(([bin]) => digits.startsWith(bin)).sort(
    (a, b) => b[0].length - a[0].length
  )[0];
  return match ? match[1] : "";
}

/**
 * Public storefront catalog — merges each record's storefront `payload`
 * (when present) with normalized columns. Editable product columns win over
 * legacy payload values. Records created from the
 * admin/publisher panels render purely from the normalized columns; the
 * storefront's shape normalizer fills in the rest. No auth: this is the
 * public storefront (sensitive payload keys are stripped).
 *
 * Campaigns with status `cancelled` are excluded here — that status is how the
 * admin/publisher panels "delete" a campaign.
 */
@Injectable()
export class CatalogService {
  async homeHero() {
    const row = await this.prisma.setting.findUnique({ where: { key: "home_hero" } });
    const value = row?.value;
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const config = value as Record<string, unknown>;
    const ids = Array.isArray(config.productIds) ? config.productIds.slice(0, 2).map(id => typeof id === "string" && UUID.test(id) ? id : "") : [];
    const products = ids.length ? await this.prisma.product.findMany({ where: { id: { in: ids.filter(Boolean) }, status: "active" }, select: { id: true, slug: true, titleFa: true, coverUrl: true } }) : [];
    return { ...config, products: ids.map(id => products.find(product => product.id === id) ?? null) };
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly cashback: CashbackService,
    private readonly digipay?: DigipayService,
    private readonly torobPay?: TorobPayService,
  ) {}

  private async gatewayPolicies() {
    const [digipay, torobPay] = await Promise.all([
      this.digipay?.configured() ? this.digipay.policy() : undefined,
      this.torobPay?.configured() ? this.torobPay.policy() : undefined,
    ]);
    return { digipay, torobPay };
  }

  private paymentGateways(
    product: Parameters<typeof productGatewayPolicy>[0],
    policies: Awaited<ReturnType<CatalogService['gatewayPolicies']>>,
  ) {
    const digipay = policies.digipay && productGatewayPolicy(product, 'digipay', policies.digipay);
    const torobPay = policies.torobPay && productGatewayPolicy(product, 'torob_pay', policies.torobPay);
    return {
      ...(digipay?.enabled ? { digipay: digipay.priceIncreasePercent } : {}),
      ...(torobPay?.enabled ? { torob_pay: torobPay.priceIncreasePercent } : {}),
    };
  }

  /**
   * The cashback rate a product page may advertise, pinned to the DATABASE:
   * the product's own override when set, otherwise the global policy rate (and
   * 0 while the policy is off). The same resolution runs at checkout, so the
   * badge on the page is exactly what an approved payment later credits.
   */
  private withCashback(
    record: Record<string, unknown>,
    ownCashbackPercent: number | null | undefined,
    policy: CashbackPolicy
  ): Record<string, unknown> {
    return {
      ...record,
      cashbackPercent: effectiveCashbackPercent(ownCashbackPercent, policy),
    };
  }

  /** JSON-safe record: BigInt → Number so payload merging can spread it. */
  private safe<T>(record: T): Record<string, unknown> {
    return JSON.parse(
      JSON.stringify(record, (_k, v) => (typeof v === "bigint" ? Number(v) : v))
    ) as Record<string, unknown>;
  }

  /** Keys that must never reach the public catalog (panel credentials etc.). */
  private static readonly SENSITIVE_PAYLOAD_KEYS = [
    "credentials",
    "plainPassword",
    "panelPassword",
  ];

  /**
   * Overlay the REAL stock on a public record, last so it always wins over the
   * legacy payload (whose `stockCount`/`inStock` were never updated by sales).
   *
   * A product with no inventory row is UNTRACKED: `stockCount` is null and it
   * stays purchasable, because most catalog products predate the inventory
   * module. The explicit «ناموجود» setting always disables sales, regardless
   * of warehouse quantities (which may include stock for existing orders).
   */
  private withAvailability(
    record: Record<string, unknown>,
    inventory: { currentStock: number; reservedStock: number } | null
  ): Record<string, unknown> & { inStock: boolean } {
    const available = inventory
      ? inventory.currentStock - inventory.reservedStock
      : null;
    return {
      ...record,
      inventoryTracked: Boolean(inventory),
      stockCount: available,
      inStock: record.productType !== "out_of_stock" && (available === null || available > 0),
    };
  }

  /** Payload copy safe for public exposure — strips credentials/secrets. */
  private publicPayload(payload: unknown): Record<string, unknown> {
    if (!payload || typeof payload !== "object") return {};
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
      if (CatalogService.SENSITIVE_PAYLOAD_KEYS.includes(key)) continue;
      out[key] = value;
    }
    return out;
  }

  /**
   * The storefront reads a publisher's bank details as one `bankCardInfo`
   * object (vendor page + checkout card), while the panels store them as plain
   * columns. Only the legacy storefront payload carries a `bankCardInfo` object,
   * and because the payload was spread LAST it overrode every later admin edit —
   * a card number the admin had just fixed (or cleared) kept showing the old
   * value, and a publisher created in the panel showed nothing at all.
   *
   * The COLUMNS are therefore the only source of the card number, the sheba and
   * the account holder: the panels own them, and a cleared value must stay
   * cleared instead of coming back from a frozen payload copy (the
   * `backfill_publisher_bank_columns` migration copied payload-only values into
   * the columns once). The bank name has no column, so it is derived from the
   * card's BIN first — it then always matches the card being displayed — and only
   * falls back to the payload when the BIN is unknown.
   */
  private withBankCardInfo(record: Record<string, unknown>): Record<string, unknown> {
    const fromPayload = (record.bankCardInfo ?? {}) as Record<string, unknown>;
    const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

    const cardNumber = text(record.bankCardNumber);
    const shebaNumber = text(record.bankSheba);
    const accountHolderName = text(record.bankAccountHolder);
    // No card number → no bank name either: naming a bank for a payment target
    // that does not exist only makes the checkout harder to understand.
    const bankName = bankNameFromCard(cardNumber) || (cardNumber ? text(fromPayload.bankName) : "");

    return {
      ...record,
      bankCardInfo: { bankName, cardNumber, shebaNumber, accountHolderName },
    };
  }

  async search(rawQuery?: string, rawPage?: string, rawLimit?: string) {
    const q = (typeof rawQuery === "string" ? rawQuery : "").trim().slice(0, 100);
    const page = Math.max(1, Math.min(10000, Number.parseInt(rawPage || "1", 10) || 1));
    const pageSize = Math.max(1, Math.min(20, Number.parseInt(rawLimit || "20", 10) || 20));
    if (!q) return { products: [], campaigns: [], publishers: [], totals: { products: 0, campaigns: 0, publishers: 0 }, page, pageSize };
    const variants = [...new Set([q, q.replace(/[يى]/g, "ی").replace(/ك/g, "ک"), q.replace(/ی/g, "ي").replace(/ک/g, "ك")])];
    const match = (field: string) => variants.map((value) => ({ [field]: { contains: value, mode: "insensitive" as const } }));
    const productsWhere = { status: "active", publisher: { status: "active" }, campaigns: { none: { status: "active" } }, OR: [...match("titleFa"), ...match("titleEn")] };
    const campaignsWhere = { status: { not: "cancelled" }, publisher: { status: "active" }, product: { status: { not: "archived" } }, OR: [...match("titleFa"), ...match("titleEn"), ...variants.flatMap((value) => [{ product: { titleFa: { contains: value, mode: "insensitive" as const } } }, { product: { titleEn: { contains: value, mode: "insensitive" as const } } }])] };
    const publishersWhere = { status: "active", OR: [...match("nameFa"), ...match("nameEn")] };
    const skip = (page - 1) * pageSize;
    const [products, campaigns, publishers, productCount, campaignCount, publisherCount] = await Promise.all([
      this.prisma.product.findMany({ where: productsWhere, select: { id: true, slug: true, titleFa: true, titleEn: true, coverUrl: true, priceToman: true, minPlayers: true, maxPlayers: true, productType: true, inventory: { select: { currentStock: true, reservedStock: true } }, publisher: { select: { nameFa: true } } }, orderBy: [{ titleFa: "asc" }, { id: "asc" }], skip, take: pageSize }),
      this.prisma.campaign.findMany({ where: campaignsWhere, select: { id: true, slug: true, titleFa: true, titleEn: true, heroBannerUrl: true, product: { select: { coverUrl: true, priceToman: true } }, publisher: { select: { nameFa: true } } }, orderBy: [{ titleFa: "asc" }, { id: "asc" }], skip, take: pageSize }),
      this.prisma.publisher.findMany({ where: publishersWhere, select: { id: true, slug: true, nameFa: true, nameEn: true, logoUrl: true }, orderBy: [{ nameFa: "asc" }, { id: "asc" }], skip, take: pageSize }),
      this.prisma.product.count({ where: productsWhere }), this.prisma.campaign.count({ where: campaignsWhere }), this.prisma.publisher.count({ where: publishersWhere }),
    ]);
    return {
      products: products.map(({ priceToman, publisher, productType, inventory, ...item }) => ({
        ...item,
        priceToman: Number(priceToman),
        publisherName: publisher.nameFa,
        inStock: this.withAvailability({ productType }, inventory).inStock,
        isComingSoon: productType === "coming_soon",
      })),
      campaigns: campaigns.map(({ product, publisher, ...item }) => ({ ...item, coverUrl: item.heroBannerUrl || product.coverUrl, priceToman: Number(product.priceToman), publisherName: publisher.nameFa })),
      publishers,
      totals: { products: productCount, campaigns: campaignCount, publishers: publisherCount }, page, pageSize,
    };
  }

  async listProducts() {
    const rows = await this.prisma.product.findMany({
      // Every active product of an ACTIVE publisher is part of the public
      // catalog. Records created from the admin/publisher panels have no
      // storefront payload — they render from the normalized columns (the
      // storefront's shape normalizer fills in the rest).
      //
      // A deactivated («بسته/غیرفعال» or «معلق») publisher stops selling: its
      // products would otherwise stay purchasable with no vendor to resolve
      // (the storefront cannot show which card to pay).
      //
      // A product whose campaign is LIVE is a PRE-ORDER: it is deliberately not
      // part of the ready-to-ship catalog. Selling the same board game as both
      // "ready to ship" and "pre-order" split its page, its stock and its orders
      // in two — the same product could be ordered at two prices. It exists
      // once, as its campaign, until that campaign stops being active.
      where: {
        status: "active",
        publisher: { status: "active" },
        campaigns: { none: { status: "active" } },
      },
      // Newest first — the storefront's homepage picks the top N games, so
      // latest additions must lead the list.
      orderBy: { createdAt: "desc" },
      include: {
        inventory: { select: { currentStock: true, reservedStock: true } },
        paymentPlans: { select: { paymentPlanId: true } },
      },
    });
    const [policy, gatewayPolicies] = await Promise.all([this.cashback.policy(), this.gatewayPolicies()]);
    return rows.map((r) => {
      const { payload, inventory, paymentPlans, ...rest } = this.safe(r);
      const planIds = Array.isArray(paymentPlans)
        ? (paymentPlans as Array<{ paymentPlanId: string }>).map((p) => p.paymentPlanId)
        : [];
      const product = this.withAvailability(
        {
          ...this.publicPayload(payload),
          ...rest,
          // The product KIND is DB truth: a stale storefront payload must not
          // keep a released game labelled «به‌زودی» (or make an unreleased one
          // look orderable) after a panel edit.
          productType: rest.productType,
          paymentPlanIds: planIds,
          paymentGateways: this.paymentGateways(r, gatewayPolicies),
        },
        (inventory as { currentStock: number; reservedStock: number } | null) ?? null
      );
      return this.withCashback(product, r.cashbackPercent, policy);
    });
  }

  async getProduct(slugOrId: string) {
    // Separate lookups — the id column is UUID, so an OR with the slug would
    // make Prisma try (and fail) to cast the slug to a UUID.
    const include = {
      inventory: { select: { currentStock: true, reservedStock: true } },
      publisher: { select: { status: true } },
      paymentPlans: { select: { paymentPlanId: true } },
      // The live campaign (when there is one) turns this page into a pre-order
      // page instead of an add-to-cart page.
      campaigns: {
        where: { status: "active" },
        select: { id: true, slug: true, titleFa: true, status: true },
        take: 1,
      },
    };
    let row = await this.prisma.product.findUnique({ where: { slug: slugOrId }, include });
    if (!row) {
      const alias = await this.prisma.productSlug.findUnique({ where: { slug: slugOrId } });
      const id = alias?.productId ?? (UUID.test(slugOrId) ? slugOrId : undefined);
      if (id) row = await this.prisma.product.findUnique({ where: { id }, include });
    }
    if (!row || row.status !== "active") {
      throw new NotFoundException("بازی مورد نظر یافت نشد.");
    }
    if (row.publisher?.status !== "active") {
      throw new NotFoundException("این محصول در حال حاضر در دسترس نیست.");
    }
    const safe = this.safe(row) as Record<string, unknown> & {
      inventory: { currentStock: number; reservedStock: number } | null;
      campaigns?: Array<{ id: string; slug: string; titleFa: string }>;
      paymentPlans?: Array<{ paymentPlanId: string }>;
    };
    const { payload, inventory, publisher: _publisher, campaigns, paymentPlans, ...rest } = safe;
    const planIds = Array.isArray(paymentPlans)
      ? paymentPlans.map((p) => p.paymentPlanId)
      : [];
    const merged = {
      ...this.publicPayload(payload),
      ...rest,
      // Same rule as the list: the column is authoritative over a frozen
      // payload copy.
      productType: rest.productType,
      paymentPlanIds: planIds,
    } as Record<string, unknown>;

    // The campaign link is DB truth and is applied LAST, so neither a stale
    // payload copy nor a cancelled campaign can leave a product flagged as a
    // pre-order (or hide a live one). The storefront reads this to keep a
    // product from being sold twice — as a ready product and as a pre-order.
    const liveCampaign = campaigns?.[0];
    if (liveCampaign) {
      merged.preorderCampaign = liveCampaign;
      merged.campaignId = liveCampaign.id;
      merged.isKickstarter = true;
    } else if (merged.campaignId || merged.isKickstarter) {
      delete merged.preorderCampaign;
      delete merged.campaignId;
      merged.isKickstarter = false;
    }

    const [policy, gatewayPolicies] = await Promise.all([this.cashback.policy(), this.gatewayPolicies()]);
    merged.paymentGateways = this.paymentGateways(row, gatewayPolicies);
    return this.withCashback(
      this.withAvailability(merged, inventory ?? null),
      row.cashbackPercent,
      policy
    );
  }

  async listPublishers() {
    const rows = await this.prisma.publisher.findMany({
      // Same as products: panel-created publishers (no payload) belong in
      // the public list too — but only while they are active.
      where: { status: "active" },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => {
      const { payload, ...rest } = this.safe(r);
      return this.withBankCardInfo({ ...rest, ...this.publicPayload(payload) });
    });
  }

  async getPublisher(slugOrId: string) {
    const row =
      (await this.prisma.publisher.findUnique({ where: { slug: slugOrId } })) ??
      (UUID.test(slugOrId) ? await this.prisma.publisher.findUnique({ where: { id: slugOrId } }) : null);
    if (!row || row.status !== "active") {
      throw new NotFoundException("ناشر یافت نشد.");
    }
    const { payload, ...rest } = this.safe(row);
    return this.withBankCardInfo({ ...rest, ...this.publicPayload(payload) });
  }

  /**
   * Turn a campaign row into the public pre-order record.
   *
   * A campaign and its linked product are ONE thing on the storefront, so the
   * response carries the product itself as `game` (same columns+payload shape as
   * `/catalog/products`), the publisher as `vendor`, and pins the three fields
   * the storefront keys or charges on to the DATABASE:
   *
   * - `gameId`/`productId` — the real product id, so a pre-order line in the
   *   cart is the product (orders, stock and coupons all resolve it; an old
   *   build fell back to the CAMPAIGN id and every coupon rejected the cart).
   * - `basePriceToman` — the product's price, which is exactly what the order
   *   transaction charges for a campaign line without a tier. A campaign could
   *   advertise a different "base price" and the buyer was shown a number the
   *   order never charged.
   * - `heroBanner`/`prototypeImages` — the campaign's own art when the panel set
   *   some, otherwise the PRODUCT's cover and gallery: the images cannot drift
   *   apart, and re-uploading the product cover updates the campaign page too.
   */
  private presentCampaign(
    row: Record<string, unknown>,
    product: Record<string, unknown> | null,
    publisher: Record<string, unknown> | null,
    policy: CashbackPolicy,
    paymentGateways: ReturnType<CatalogService['paymentGateways']>,
  ): Record<string, unknown> {
    const { payload, product: _product, publisher: _publisher, ...rest } = row;
    const record: Record<string, unknown> = { ...rest, ...this.publicPayload(payload),
      termsFa: rest.termsFa,
      ...(Array.isArray(rest.tiers) ? { tiers: rest.tiers } : {}),
      ...(Array.isArray(rest.updates) ? { updates: rest.updates } : { updates: [] }),
      ...(Array.isArray(rest.faqs) ? { faqs: rest.faqs } : { faqs: [] }),
    };
    if (!product) return record;

    // The cashback rate is the product's (a campaign has no separate rate), and
    // it is pinned here like the price — a stale payload copy cannot advertise
    // a different percentage than the product's orders will earn.
    const cashbackPercent = effectiveCashbackPercent(
      typeof product.cashbackPercent === "number" ? product.cashbackPercent : null,
      policy
    );
    const game: Record<string, unknown> = {
      ...this.storefrontProduct(product),
      cashbackPercent,
      paymentGateways,
    };
    const gallery = Array.isArray(game.galleryUrls) ? (game.galleryUrls as string[]) : [];
    const recordHero = this.text(record.heroBannerUrl) || this.text(record.heroBanner);
    const heroBanner = recordHero || this.text(game.coverUrl);
    const ownPrototypes = Array.isArray(record.prototypeUrls) && record.prototypeUrls.length
      ? (record.prototypeUrls as string[])
      : Array.isArray(record.prototypeImages) && record.prototypeImages.length
        ? (record.prototypeImages as string[])
        : [];
    const prototypeImages = ownPrototypes.length ? ownPrototypes : gallery;

    return {
      ...record,
      gameId: game.id,
      productId: game.id,
      game,
      cashbackPercent,
      basePriceToman: Number(game.priceToman ?? record.basePriceToman ?? 0),
      heroBanner,
      heroBannerUrl: heroBanner,
      prototypeImages,
      prototypeUrls: prototypeImages,
      ...(publisher
        ? { vendorId: publisher.id, vendor: this.withBankCardInfo(publisher) }
        : {}),
    };
  }

  /** Trimmed string accessor for optional payload/column values. */
  private text(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
  }

  /** Columns + payload for one product, exactly as /catalog/products serves it. */
  private storefrontProduct(row: Record<string, unknown>): Record<string, unknown> {
    const { payload, paymentPlans, ...rest } = row;
    const planIds = Array.isArray(paymentPlans)
      ? paymentPlans.map((p: any) => p.paymentPlanId ?? p)
      : (row.paymentPlanIds as string[] | undefined);
    return {
      ...this.publicPayload(payload),
      ...rest,
      // The column is the product KIND's source of truth (see listProducts).
      productType: rest.productType,
      ...(planIds !== undefined ? { paymentPlanIds: planIds } : {}),
    } as Record<string, unknown>;
  }

  /** Count linked lines and match unlinked panel/imported sales by product and order date. */
  private async preorderStats(campaigns: { id: string; productId: string }[]) {
    const stats = new Map<string, { units: number; backers: number; pledgedToman: number }>();
    if (campaigns.length === 0) return stats;

    const campaignIds = campaigns.map(({ id }) => id);
    const requested = new Set(campaignIds);
    const productIds = [...new Set(campaigns.map(({ productId }) => productId))];

    const rows = await this.prisma.orderItem.findMany({
      where: {
        lineKind: "product",
        OR: [
          { campaignId: { in: campaignIds } },
          { campaignId: null, campaignTier: { is: { campaignId: { in: campaignIds } } } },
          { campaignId: null, campaignTierId: null, productId: { in: productIds } },
        ],
        order: { is: { parentOrderId: null, orderStatus: { notIn: ["cancelled", "refunded"] } } },
      },
      select: {
        campaignId: true,
        campaignTier: { select: { campaignId: true } },
        productId: true,
        quantity: true,
        lineTotalToman: true,
        order: { select: { customerId: true, createdAt: true } },
      },
    });

    // Consider campaigns beyond the current response so list and detail
    // attribute a line the same way even when a product has competing campaigns.
    const unlinkedProducts = [...new Set(rows
      .filter((row) => !row.campaignId && !row.campaignTier)
      .map((row) => row.productId))];
    const candidates = unlinkedProducts.length
      ? await this.prisma.campaign.findMany({
          where: { productId: { in: unlinkedProducts }, status: { notIn: ["draft", "scheduled"] } },
          select: { id: true, productId: true, startDate: true, endDate: true },
        })
      : [];
    const candidatesByProduct = new Map<string, typeof candidates>();
    for (const candidate of candidates) {
      const productCampaigns = candidatesByProduct.get(candidate.productId) ?? [];
      productCampaigns.push(candidate);
      candidatesByProduct.set(candidate.productId, productCampaigns);
    }

    const customers = new Map<string, Set<string>>();
    for (const row of rows) {
      let id = row.campaignId ?? row.campaignTier?.campaignId;
      if (!id) {
        const orderDate = row.order.createdAt;
        const matches = candidatesByProduct.get(row.productId)?.filter(({ startDate, endDate }) =>
          (!startDate || startDate <= orderDate) && (!endDate || orderDate <= endDate)
        );
        if (matches?.length === 1) id = matches[0].id;
      }
      if (!id || !requested.has(id)) continue;

      const entry = stats.get(id) ?? { units: 0, backers: 0, pledgedToman: 0 };
      entry.units += row.quantity;
      entry.pledgedToman += Number(row.lineTotalToman);
      stats.set(id, entry);
      const backers = customers.get(id) ?? new Set<string>();
      backers.add(row.order.customerId);
      customers.set(id, backers);
    }
    for (const [id, backers] of customers) {
      const entry = stats.get(id);
      if (entry) entry.backers = backers.size;
    }
    return stats;
  }

  /**
   * Overlay the live pre-order tallies on a public campaign, LAST so real data
   * always wins over the seeded payload copy: `preordersCount` is the unit
   * count the production quota is measured in, `backersCount` is the distinct
   * customers behind it and `raisedToman` the pledged value of those lines.
   *
   * The legacy `currentPreordersCount` is dropped from the response — it was a
   * demo counter nobody maintained, and leaving it in invites a client to read
   * it as a real tally again.
   */
  private withPreorderStats(
    record: Record<string, unknown>,
    campaign: Pick<Campaign, "status" | "endDate" | "targetQuotaCount" | "quotaReachedManually">,
    stats: { units: number; backers: number; pledgedToman: number } | undefined
  ): Record<string, unknown> {
    const live = stats ?? { units: 0, backers: 0, pledgedToman: 0 };
    const { currentPreordersCount: _staleCounter, quotaReachedManually: _manualFlag, ...rest } = record;
    const { status, endDate, targetQuotaCount, quotaReachedManually } = campaign;
    const finished = ["ended", "successfully_funded", "fulfilled", "failed"].includes(status)
      || (status === "active" && endDate != null && endDate.getTime() <= Date.now());
    const launched = finished || status === "active";
    const quotaReached = launched && (quotaReachedManually === true
      || (finished && targetQuotaCount != null && targetQuotaCount > 0 && live.units >= targetQuotaCount));
    return {
      ...rest,
      targetQuotaCount,
      quotaReached,
      preordersCount: live.units,
      backersCount: live.backers,
      raisedToman: live.pledgedToman,
    };
  }

  async listCampaigns() {
    const rows = await this.prisma.campaign.findMany({
      // A cancelled campaign is a removed campaign: the panels' "delete"
      // is a soft cancel, so the public catalog must not list it. Ended /
      // failed / funded campaigns stay visible as history. A deactivated
      // publisher's campaigns are gone with it (same rule as its products).
      where: { status: { not: "cancelled" }, publisher: { status: "active" }, product: { status: { not: "archived" } } },
      orderBy: { createdAt: "asc" },
      include: {
        tiers: { orderBy: { sortOrder: "asc" as const } },
        updates: { where: { isBackersOnly: false, publishedAt: { lte: new Date() } }, orderBy: { publishedAt: "desc" as const } },
        faqs: { orderBy: { sortOrder: "asc" as const } },
        product: { include: { paymentPlans: { select: { paymentPlanId: true } } } },
        publisher: true,
      },
    });
    // One aggregate for every listed campaign, then the live tally is overlaid
    // on each presented record (see withPreorderStats).
    const [policy, gatewayPolicies, stats] = await Promise.all([
      this.cashback.policy(), this.gatewayPolicies(), this.preorderStats(rows),
    ]);
    return rows.map((r) => {
      const safe = this.safe(r) as Record<string, unknown>;
      const product = (safe.product ?? null) as Record<string, unknown> | null;
      const publisher = (safe.publisher ?? null) as Record<string, unknown> | null;
      const gateways = r.status === "active" && r.product?.status === "active" && r.product.productType !== "out_of_stock"
        ? this.paymentGateways(r.product, gatewayPolicies) : {};
      return this.withPreorderStats(
        this.presentCampaign(safe, product, publisher, policy, gateways),
        r,
        stats.get(r.id)
      );
    });
  }

  /**
   * ACTIVE purchasable addons of a product, for the campaign pre-order page.
   * The campaign page charges the linked product's base price and lets the
   * customer tick optional extras — those live on the product (product_addons)
   * and are validated server-side again at order time. Only ACTIVE rows are
   * exposed, ordered for display.
   */
  async listProductAddons(productIdOrSlug: string) {
    const product =
      (await this.prisma.product.findUnique({
        where: { slug: productIdOrSlug },
        select: { id: true, status: true },
      })) ??
      (UUID.test(productIdOrSlug) ? await this.prisma.product.findUnique({
        where: { id: productIdOrSlug },
        select: { id: true, status: true },
      }) : null);
    if (!product || product.status !== "active") {
      throw new NotFoundException("محصول یافت نشد.");
    }
    const rows = await this.prisma.productAddon.findMany({
      where: { productId: product.id, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        titleFa: true,
        description: true,
        priceToman: true,
        sortOrder: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      titleFa: r.titleFa,
      descriptionFa: r.description ?? "",
      priceToman: Number(r.priceToman),
      sortOrder: r.sortOrder,
    }));
  }

  async getCampaign(slugOrId: string) {
    const include = {
      tiers: { orderBy: { sortOrder: "asc" as const } },
      updates: {
        where: { isBackersOnly: false, publishedAt: { lte: new Date() } },
        orderBy: { publishedAt: "desc" as const },
      },
      faqs: { orderBy: { sortOrder: "asc" as const } },
      product: { include: { paymentPlans: { select: { paymentPlanId: true } } } },
      publisher: true,
    } as const;
    const row =
      (await this.prisma.campaign.findUnique({ where: { slug: slugOrId }, include })) ??
      (UUID.test(slugOrId) ? await this.prisma.campaign.findUnique({ where: { id: slugOrId }, include }) : null);
    // Same rule as the list: a cancelled campaign is no longer public. The
    // authenticated /v1/campaigns/:id endpoint still reads it for the panels.
    if (!row || row.status === "cancelled" || row.publisher?.status !== "active" || row.product?.status === "archived") {
      throw new NotFoundException("کمپین یافت نشد.");
    }
    const safe = this.safe(row) as Record<string, unknown>;
    const product = (safe.product ?? null) as Record<string, unknown> | null;
    const publisher = (safe.publisher ?? null) as Record<string, unknown> | null;
    const [policy, gatewayPolicies, stats] = await Promise.all([
      this.cashback.policy(), this.gatewayPolicies(), this.preorderStats([row]),
    ]);
    const gateways = row.status === "active" && row.product?.status === "active" && row.product.productType !== "out_of_stock"
      ? this.paymentGateways(row.product, gatewayPolicies) : {};
    return this.withPreorderStats(
      this.presentCampaign(safe, product, publisher, policy, gateways),
      row,
      stats.get(row.id)
    );
  }

  async listPosts() {
    return this.prisma.blogPost.findMany({
      where: { status: 'published', OR: [{ publishedAt: null }, { publishedAt: { lte: new Date() } }] },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      select: { slug: true, titleFa: true, coverUrl: true, seoDescription: true, robots: true, publishedAt: true, createdAt: true },
    });
  }

  async getPost(slug: string) {
    const post = await this.prisma.blogPost.findFirst({ where: { slug, status: 'published', OR: [{ publishedAt: null }, { publishedAt: { lte: new Date() } }] } });
    if (!post) throw new NotFoundException('مقاله یافت نشد.');
    return post;
  }

  async listPages() {
    return this.prisma.page.findMany({
      where: { status: 'published' }, orderBy: { titleFa: 'asc' },
      select: { slug: true, titleFa: true, robots: true, updatedAt: true },
    });
  }

  async getPage(slug: string) {
    const page = await this.prisma.page.findFirst({ where: { slug, status: 'published' } });
    if (!page) throw new NotFoundException('صفحه یافت نشد.');
    return page;
  }
}
