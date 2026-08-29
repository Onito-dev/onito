import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

/**
 * Public storefront catalog — returns the store's rich shapes (BoardGame,
 * Vendor, KickstarterCampaign) stored verbatim in each record's `payload`
 * column, merged over the normalized columns. No auth: this is the public
 * storefront.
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

  async listProducts() {
    const rows = await this.prisma.product.findMany({
      // Only storefront records carry a payload; demo/admin records (payload
      // null) are not part of the public catalog.
      where: { status: "active", payload: { not: Prisma.JsonNull } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => {
      const { payload, ...rest } = this.safe(r);
      return { ...rest, ...(payload as Record<string, unknown> | null) };
    });
  }

  async getProduct(slugOrId: string) {
    // Separate lookups — the id column is UUID, so an OR with the slug would
    // make Prisma try (and fail) to cast the slug to a UUID.
    const row =
      (await this.prisma.product.findUnique({ where: { slug: slugOrId } })) ??
      (await this.prisma.product.findUnique({ where: { id: slugOrId } }));
    if (!row || row.status !== "active" || !row.payload) {
      throw new NotFoundException("بازی مورد نظر یافت نشد.");
    }
    const { payload, ...rest } = this.safe(row);
    return { ...rest, ...(payload as Record<string, unknown> | null) };
  }

  async listPublishers() {
    const rows = await this.prisma.publisher.findMany({
      where: { status: "active", payload: { not: Prisma.JsonNull } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => {
      const { payload, ...rest } = this.safe(r);
      return { ...rest, ...(payload as Record<string, unknown> | null) };
    });
  }

  async getPublisher(slugOrId: string) {
    const row =
      (await this.prisma.publisher.findUnique({ where: { slug: slugOrId } })) ??
      (await this.prisma.publisher.findUnique({ where: { id: slugOrId } }));
    if (!row || row.status !== "active" || !row.payload) {
      throw new NotFoundException("ناشر یافت نشد.");
    }
    const { payload, ...rest } = this.safe(row);
    return { ...rest, ...(payload as Record<string, unknown> | null) };
  }

  async listCampaigns() {
    const rows = await this.prisma.campaign.findMany({
      where: { payload: { not: Prisma.JsonNull } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => {
      const { payload, ...rest } = this.safe(r);
      return { ...rest, ...(payload as Record<string, unknown> | null) };
    });
  }

  async getCampaign(slugOrId: string) {
    const row =
      (await this.prisma.campaign.findUnique({ where: { slug: slugOrId } })) ??
      (await this.prisma.campaign.findUnique({ where: { id: slugOrId } }));
    if (!row || !row.payload) throw new NotFoundException("کمپین یافت نشد.");
    const { payload, ...rest } = this.safe(row);
    return { ...rest, ...(payload as Record<string, unknown> | null) };
  }
}
