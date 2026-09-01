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

  async get(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { publisher: { select: publisherSelect } },
    });
    if (!product) throw new NotFoundException("محصول یافت نشد.");
    return product;
  }

  async create(body: CreateProductBody, actor: AuthUser, ip?: string) {
    const data = pick<Prisma.ProductCreateInput>(
      body as unknown as Record<string, unknown>,
      PRODUCT_UPDATE_FIELDS
    );
    data.publisher = { connect: { id: body.publisherId } };

    const product = await this.prisma.product.create({ data });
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

    // Mass-assignment safe: only whitelisted fields; publisherId changes go
    // through admin flows only.
    const data = pick<Prisma.ProductUpdateInput>(
      body as unknown as Record<string, unknown>,
      PRODUCT_UPDATE_FIELDS
    );
    delete data.publisher;

    const product = await this.prisma.product.update({ where: { id }, data });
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
      },
      newValue: {
        priceToman: product.priceToman,
        status: product.status,
        titleFa: product.titleFa,
      },
    });
    return product;
  }

  async remove(id: string, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("محصول یافت نشد.");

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