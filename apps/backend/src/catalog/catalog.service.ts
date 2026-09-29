import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

/**
 * Public storefront catalog — merges each record's storefront `payload`
 * (when present) over the normalized columns. Records created from the
 * admin/publisher panels render purely from the normalized columns; the
 * storefront's shape normalizer fills in the rest. No auth: this is the
 * public storefront (sensitive payload keys are stripped).
 *
 * Campaigns with status `cancelled` are excluded here — that status is how the
 * admin/publisher panels "delete" a campaign.
 */
@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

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
   * module. Only a tracked row can report zero and turn `inStock` off.
   */
  private withAvailability(
    record: Record<string, unknown>,
    inventory: { currentStock: number; reservedStock: number } | null
  ): Record<string, unknown> {
    const available = inventory
      ? inventory.currentStock - inventory.reservedStock
      : null;
    return {
      ...record,
      inventoryTracked: Boolean(inventory),
      stockCount: available,
      inStock: available === null ? true : available > 0,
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

  async listProducts() {
    const rows = await this.prisma.product.findMany({
      // Every active product is part of the public catalog. Records created
      // from the admin/publisher panels have no storefront payload — they
      // render from the normalized columns (the storefront's shape
      // normalizer fills in the rest).
      where: { status: "active" },
      // Newest first — the storefront's homepage picks the top N games, so
      // latest additions must lead the list.
      orderBy: { createdAt: "desc" },
      include: { inventory: { select: { currentStock: true, reservedStock: true } } },
    });
    return rows.map((r) => {
      const { payload, inventory, ...rest } = this.safe(r);
      return this.withAvailability(
        { ...rest, ...this.publicPayload(payload) },
        (inventory as { currentStock: number; reservedStock: number } | null) ?? null
      );
    });
  }

  async getProduct(slugOrId: string) {
    // Separate lookups — the id column is UUID, so an OR with the slug would
    // make Prisma try (and fail) to cast the slug to a UUID.
    const row =
      (await this.prisma.product.findUnique({
        where: { slug: slugOrId },
        include: { inventory: { select: { currentStock: true, reservedStock: true } } },
      })) ??
      (await this.prisma.product.findUnique({
        where: { id: slugOrId },
        include: { inventory: { select: { currentStock: true, reservedStock: true } } },
      }));
    if (!row || row.status !== "active") {
      throw new NotFoundException("بازی مورد نظر یافت نشد.");
    }
    const { payload, inventory, ...rest } = this.safe(row);
    return this.withAvailability(
      { ...rest, ...this.publicPayload(payload) },
      (inventory as { currentStock: number; reservedStock: number } | null) ?? null
    );
  }

  async listPublishers() {
    const rows = await this.prisma.publisher.findMany({
      // Same as products: panel-created publishers (no payload) belong in
      // the public list too.
      where: { status: "active" },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => {
      const { payload, ...rest } = this.safe(r);
      return { ...rest, ...this.publicPayload(payload) };
    });
  }

  async getPublisher(slugOrId: string) {
    const row =
      (await this.prisma.publisher.findUnique({ where: { slug: slugOrId } })) ??
      (await this.prisma.publisher.findUnique({ where: { id: slugOrId } }));
    if (!row || row.status !== "active") {
      throw new NotFoundException("ناشر یافت نشد.");
    }
    const { payload, ...rest } = this.safe(row);
    return { ...rest, ...this.publicPayload(payload) };
  }

  async listCampaigns() {
    const rows = await this.prisma.campaign.findMany({
      // A cancelled campaign is a removed campaign: the panels' "delete"
      // is a soft cancel, so the public catalog must not list it. Ended /
      // failed / funded campaigns stay visible as history.
      where: { status: { not: "cancelled" } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => {
      const { payload, ...rest } = this.safe(r);
      return { ...rest, ...this.publicPayload(payload) };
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
      (await this.prisma.product.findUnique({
        where: { id: productIdOrSlug },
        select: { id: true, status: true },
      }));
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
    const row =
      (await this.prisma.campaign.findUnique({ where: { slug: slugOrId } })) ??
      (await this.prisma.campaign.findUnique({ where: { id: slugOrId } }));
    // Same rule as the list: a cancelled campaign is no longer public. The
    // authenticated /v1/campaigns/:id endpoint still reads it for the panels.
    if (!row || row.status === "cancelled") {
      throw new NotFoundException("کمپین یافت نشد.");
    }
    const { payload, ...rest } = this.safe(row);
    return { ...rest, ...this.publicPayload(payload) };
  }
}
