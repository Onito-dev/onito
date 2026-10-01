import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CreateProductBody, UpdateProductBody } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";
import { withUniqueConflict } from "../common/utils/prisma-errors";

/** Mass-assignment whitelist — only these fields can be written via the API. */
const PRODUCT_UPDATE_FIELDS = [
  "slug", "titleFa", "titleEn", "sku", "isbn", "barcode",
  "productType", "status", "priceToman", "originalPriceToman",
  "minPlayers", "maxPlayers", "bestPlayerCount", "minPlaytimeMin", "maxPlaytimeMin",
  "minAge", "complexityWeight", "boxLengthMm", "boxWidthMm", "boxHeightMm", "weightGrams",
  "designer", "author", "translator", "language", "releaseYear",
  "bggId", "bggRank", "rating", "reviewsCount",
  "shortDescriptionFa", "descriptionFa", "featuresFa", "contentsListFa",
  "coverUrl", "galleryUrls", "videoUrl",
  "installmentSupported", "targetQuotaCount", "minAdvanceDepositPercent",
  "cashbackPercent",
] as const;

function pick<T>(body: Record<string, unknown>, fields: readonly string[]): T {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (body[f] !== undefined) out[f] = body[f];
  }
  return out as T;
}

const publisherSelect = { id: true, nameFa: true, slug: true };

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);

    const where: Prisma.ProductWhereInput = {};
    if (params.search) {
      where.OR = [
        { titleFa: contains(params.search) },
        { titleEn: contains(params.search) },
      ];
    }
    if (typeof query.status === "string" && query.status) where.status = query.status;
    if (typeof query.productType === "string" && query.productType) where.productType = query.productType;

    // Publisher isolation: a publisher-role caller only sees their own products.
    if (user.publisherId && user.roles.includes("publisher")) {
      where.publisherId = user.publisherId;
    } else if (typeof query.publisherId === "string" && query.publisherId) {
      where.publisherId = query.publisherId;
    }

    const [data, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: params.orderBy as Prisma.ProductOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: { publisher: { select: publisherSelect } },
      }),
      this.prisma.product.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async get(id: string, user: AuthUser) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { publisher: { select: publisherSelect } },
    });
    if (!product) throw new NotFoundException("محصول یافت نشد.");

    // Publisher isolation: publishers may only read their own products —
    // changing the ID in the URL must never leak another publisher's data.
    if (
      user.publisherId &&
      user.roles.includes("publisher") &&
      product.publisherId !== user.publisherId
    ) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }
    return product;
  }

  async create(body: CreateProductBody, actor: AuthUser, ip?: string) {
    const data = pick<Prisma.ProductCreateInput>(
      body as unknown as Record<string, unknown>,
      PRODUCT_UPDATE_FIELDS
    );
    // Publisher isolation: publishers may only create products under their own
    // publisher account — the body's publisherId is ignored/overridden.
    if (actor.publisherId && actor.roles.includes("publisher")) {
      data.publisher = { connect: { id: actor.publisherId } };
    } else {
      data.publisher = { connect: { id: body.publisherId } };
    }

    // `slug`/`sku` are unique — a duplicate is a 409, not a 500.
    const product = await withUniqueConflict("محصول", () =>
      this.prisma.product.create({ data })
    );
    await this.audit.write({
      actor,
      ip,
      action: "CREATE_PRODUCT",
      entityKind: "Product",
      entityId: product.id,
      newValue: { titleFa: product.titleFa, priceToman: product.priceToman },
    });
    return product;
  }

  async update(id: string, body: UpdateProductBody, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("محصول یافت نشد.");

    // Publisher isolation: publishers may only edit their own products.
    if (actor.publisherId && actor.roles.includes("publisher")) {
      if (existing.publisherId !== actor.publisherId) {
        throw new ForbiddenException("دسترسی غیرمجاز.");
      }
    }

    // Only admins may reassign the product to another publisher.
    let publisherReassign: Prisma.ProductUpdateInput["publisher"];
    if (body.publisherId && body.publisherId !== existing.publisherId) {
      if (actor.publisherId && actor.roles.includes("publisher")) {
        throw new ForbiddenException("تغییر ناشر محصول فقط توسط مدیر امکان‌پذیر است.");
      }
      const target = await this.prisma.publisher.findUnique({
        where: { id: body.publisherId },
        select: { id: true },
      });
      if (!target) throw new NotFoundException("ناشر مورد نظر یافت نشد.");
      publisherReassign = { connect: { id: body.publisherId } };
    }

    // Mass-assignment safe: only whitelisted fields; publisherId goes through
    // the validated reassign flow above.
    const data = pick<Prisma.ProductUpdateInput>(
      body as unknown as Record<string, unknown>,
      PRODUCT_UPDATE_FIELDS
    );
    delete data.publisher;
    if (publisherReassign) data.publisher = publisherReassign;

    const product = await withUniqueConflict("محصول", () =>
      this.prisma.product.update({ where: { id }, data })
    );

    // A price change moves the linked campaigns' advertised base price with it.
    // The public campaign page is already derived from the product (the catalog
    // overrides `basePriceToman` with the product's price on read), so this is
    // what keeps the PANELS — admin and publisher — showing the same number the
    // storefront charges instead of a stale copy of the old price.
    if (product.priceToman !== existing.priceToman) {
      await this.prisma.campaign.updateMany({
        where: { productId: id },
        data: { basePriceToman: product.priceToman },
      });
    }

    // The cashback override mirrors to the linked campaigns the same way: a
    // campaign and its product are one thing, so the panels must never show a
    // rate the product's orders do not earn. The public catalog pins the value
    // from the product on read; this keeps the mirrored COLUMN in sync.
    if (product.cashbackPercent !== existing.cashbackPercent) {
      await this.prisma.campaign.updateMany({
        where: { productId: id },
        data: { cashbackPercent: product.cashbackPercent },
      });
    }

    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_PRODUCT",
      entityKind: "Product",
      entityId: id,
      previousValue: {
        priceToman: existing.priceToman,
        status: existing.status,
        titleFa: existing.titleFa,
        publisherId: existing.publisherId,
        cashbackPercent: existing.cashbackPercent,
      },
      newValue: {
        priceToman: product.priceToman,
        status: product.status,
        titleFa: product.titleFa,
        publisherId: product.publisherId,
        cashbackPercent: product.cashbackPercent,
      },
    });
    return product;
  }

  // ── Product addons (افزونه‌ها) ─────────────────────────────────────

  /** Asserts the caller may manage the product (admin, or owning publisher). */
  private async assertCanManageProduct(productId: string, actor: AuthUser): Promise<void> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, publisherId: true },
    });
    if (!product) throw new NotFoundException("محصول یافت نشد.");
    if (actor.publisherId && actor.roles.includes("publisher")) {
      if (product.publisherId !== actor.publisherId) {
        throw new ForbiddenException("دسترسی غیرمجاز.");
      }
    }
  }

  async listAddons(productId: string, user: AuthUser) {
    await this.assertCanManageProduct(productId, user);
    return this.prisma.productAddon.findMany({
      where: { productId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
  }

  async createAddon(
    productId: string,
    body: { titleFa: string; description?: string; priceToman: number; isActive: boolean; sortOrder: number },
    actor: AuthUser,
    ip?: string
  ) {
    await this.assertCanManageProduct(productId, actor);
    const addon = await this.prisma.productAddon.create({
      data: {
        productId,
        titleFa: body.titleFa,
        description: body.description ?? null,
        priceToman: BigInt(body.priceToman ?? 0),
        isActive: body.isActive,
        sortOrder: body.sortOrder ?? 0,
      },
    });
    await this.audit.write({
      actor,
      ip,
      action: "CREATE_PRODUCT_ADDON",
      entityKind: "ProductAddon",
      entityId: addon.id,
      newValue: { productId, titleFa: addon.titleFa, priceToman: body.priceToman ?? 0 },
    });
    return addon;
  }

  async updateAddon(
    productId: string,
    addonId: string,
    body: { titleFa: string; description?: string; priceToman: number; isActive: boolean; sortOrder: number },
    actor: AuthUser,
    ip?: string
  ) {
    await this.assertCanManageProduct(productId, actor);
    const existing = await this.prisma.productAddon.findFirst({
      where: { id: addonId, productId },
    });
    if (!existing) throw new NotFoundException("افزونه یافت نشد.");

    const addon = await this.prisma.productAddon.update({
      where: { id: addonId },
      data: {
        titleFa: body.titleFa,
        description: body.description ?? null,
        priceToman: BigInt(body.priceToman ?? 0),
        isActive: body.isActive,
        sortOrder: body.sortOrder ?? 0,
      },
    });
    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_PRODUCT_ADDON",
      entityKind: "ProductAddon",
      entityId: addonId,
      previousValue: { titleFa: existing.titleFa, priceToman: Number(existing.priceToman), isActive: existing.isActive },
      newValue: { titleFa: addon.titleFa, priceToman: Number(addon.priceToman), isActive: addon.isActive },
    });
    return addon;
  }

  async removeAddon(productId: string, addonId: string, actor: AuthUser, ip?: string) {
    await this.assertCanManageProduct(productId, actor);
    const existing = await this.prisma.productAddon.findFirst({
      where: { id: addonId, productId },
    });
    if (!existing) throw new NotFoundException("افزونه یافت نشد.");
    await this.prisma.productAddon.delete({ where: { id: addonId } });
    await this.audit.write({
      actor,
      ip,
      action: "DELETE_PRODUCT_ADDON",
      entityKind: "ProductAddon",
      entityId: addonId,
      previousValue: { productId, titleFa: existing.titleFa },
    });
    return { id: addonId };
  }

  async remove(id: string, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("محصول یافت نشد.");

    // Publisher isolation: publishers may only archive their own products.
    if (actor.publisherId && actor.roles.includes("publisher")) {
      if (existing.publisherId !== actor.publisherId) {
        throw new ForbiddenException("دسترسی غیرمجاز.");
      }
    }

    const product = await this.prisma.product.update({
      where: { id },
      data: { status: "archived" },
    });
    await this.audit.write({
      actor,
      ip,
      action: "DELETE_PRODUCT",
      entityKind: "Product",
      entityId: id,
      previousValue: { status: existing.status },
      newValue: { status: product.status },
    });
    return product;
  }
}