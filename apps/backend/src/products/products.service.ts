import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CreateProductBody, UpdateProductBody, ProductShippingMethodBody } from "@onito/shared-types";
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
  "seoTitle", "seoDescription", "ogImageUrl", "robots",
  "coverUrl", "galleryUrls", "videoUrl",
  "installmentSupported", "targetQuotaCount", "minAdvanceDepositPercent",
  "torobPayEnabled", "torobPayFeePercent", "digipayEnabled", "digipayFeePercent",
  "cashbackPercent", "useCustomShipping",
] as const;

function pick<T>(body: Record<string, unknown>, fields: readonly string[]): T {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (body[f] !== undefined) out[f] = body[f];
  }
  return out as T;
}

/** Only two indexing states are meaningful to the storefront. */
function normalizeRobots(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  return value.toLowerCase().includes('noindex') ? 'noindex, follow' : 'index, follow';
}

const publisherSelect = { id: true, nameFa: true, slug: true };
const shippingMethodsInclude = { where: { isActive: true }, orderBy: { baseCostToman: "asc" as const } };

/** Retire changed methods instead of rewriting the delivery choice on past orders. */
async function syncProductShipping(
  tx: Prisma.TransactionClient,
  productId: string,
  enabled: boolean,
  methods?: ProductShippingMethodBody[],
) {
  const current = await tx.shippingMethod.findMany({ where: { productId, isActive: true } });
  if (enabled && (methods ?? current).length === 0) {
    throw new BadRequestException("برای ارسال اختصاصی محصول، حداقل یک روش ارسال تعریف کنید.");
  }
  if (methods === undefined) return;
  const ids = methods.flatMap(method => method.id ? [method.id] : []);
  if (new Set(ids).size !== ids.length || ids.some(id => !current.some(method => method.id === id))) {
    throw new BadRequestException("روش ارسال به این محصول تعلق ندارد یا غیرفعال است.");
  }
  const retained: string[] = [];
  for (const method of methods) {
    const data = {
      nameFa: method.nameFa,
      carrier: method.carrier || null,
      pricingMode: method.pricingMode,
      baseCostToman: BigInt(method.pricingMode === "fixed" ? method.baseCostToman : 0),
    };
    const previous = current.find(row => row.id === method.id);
    if (previous && previous.nameFa === data.nameFa && previous.carrier === data.carrier &&
      previous.pricingMode === data.pricingMode && previous.baseCostToman === data.baseCostToman) {
      retained.push(previous.id);
    } else {
      const created = await tx.shippingMethod.create({ data: { ...data, productId } });
      retained.push(created.id);
    }
  }
  await tx.shippingMethod.updateMany({
    where: { productId, isActive: true, id: { notIn: retained } },
    data: { isActive: false },
  });
}

function contentFields<T extends { categoryNames: unknown; mechanismNames: unknown }>(product: T) {
  return { ...product,
    categories: Array.isArray(product.categoryNames) ? product.categoryNames.filter((v): v is string => typeof v === 'string') : [],
    mechanisms: Array.isArray(product.mechanismNames) ? product.mechanismNames.filter((v): v is string => typeof v === 'string') : [],
  };
}

function validateRanges(product: Record<string, unknown>) {
  for (const [min, max, label] of [['minPlayers', 'maxPlayers', 'تعداد بازیکن'], ['minPlaytimeMin', 'maxPlaytimeMin', 'زمان بازی']]) {
    const from = product[min]; const to = product[max];
    if ((typeof from === 'number' && from < 1) || (typeof to === 'number' && to < 1) ||
      (typeof from === 'number' && typeof to === 'number' && from > to)) {
      throw new BadRequestException(`بازه ${label} معتبر نیست؛ حداقل باید مثبت و کوچک‌تر یا مساوی حداکثر باشد.`);
    }
  }
}

function isPublisherOnly(actor: AuthUser): boolean {
  return (
    Boolean(actor.roles.includes("publisher")) &&
    !actor.roles.includes("admin") &&
    !actor.roles.includes("super_admin")
  );
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);

    // Archived products are only visible through the explicit archive filter.
    const where: Prisma.ProductWhereInput = { status: { not: "archived" } };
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
        include: {
          publisher: { select: publisherSelect },
          paymentPlans: { select: { paymentPlanId: true } },
          shippingMethods: shippingMethodsInclude,
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    const mapped = data.map(({ paymentPlans, ...p }) => ({
      ...contentFields(p),
      paymentPlanIds: paymentPlans.map((pp) => pp.paymentPlanId),
    }));

    return buildPaginated(mapped, total, params);
  }

  async get(id: string, user: AuthUser) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        publisher: { select: publisherSelect },
        paymentPlans: { select: { paymentPlanId: true } },
        shippingMethods: shippingMethodsInclude,
      },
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
    const { paymentPlans, ...rest } = product;
    return {
      ...contentFields(rest),
      paymentPlanIds: paymentPlans.map((pp) => pp.paymentPlanId),
    };
  }

  async create(body: CreateProductBody, actor: AuthUser, ip?: string) {
    if (!body.slug?.trim()) throw new BadRequestException('اسلاگ محصول الزامی است.');
    validateRanges(body as Record<string, unknown>);
    const data = pick<Prisma.ProductCreateInput>(
      body as unknown as Record<string, unknown>,
      PRODUCT_UPDATE_FIELDS
    );
    if (isPublisherOnly(actor)) delete (data as Record<string, unknown>).robots;
    else if (body.robots !== undefined) data.robots = normalizeRobots(body.robots);
    data.categoryNames = [...new Set(body.categories ?? [])];
    data.mechanismNames = [...new Set(body.mechanisms ?? [])];
    data.slugs = { create: { slug: body.slug } };
    // Publisher isolation: publishers may only create products under their own
    // publisher account — the body's publisherId is ignored/overridden.
    if (actor.publisherId && actor.roles.includes("publisher")) {
      data.publisher = { connect: { id: actor.publisherId } };
    } else {
      data.publisher = { connect: { id: body.publisherId } };
    }

    if (isPublisherOnly(actor)) {
      data.status = "draft";
    }

    // `slug`/`sku` are unique — a duplicate is a 409, not a 500.
    const product = await withUniqueConflict("محصول", () =>
      this.prisma.$transaction(async (tx) => {
        const created = await tx.product.create({ data });
        if (body.useCustomShipping || body.shippingMethods !== undefined) {
          await syncProductShipping(tx, created.id, body.useCustomShipping ?? false, body.shippingMethods);
        }
        return tx.product.findUniqueOrThrow({
          where: { id: created.id }, include: { shippingMethods: shippingMethodsInclude },
        });
      })
    );

    if (isPublisherOnly(actor) && actor.publisherId) {
      await this.prisma.approvalRequest.create({
        data: {
          publisherId: actor.publisherId,
          requesterId: actor.id,
          entityKind: "Product",
          entityId: product.id,
          proposedChanges: { status: "active" },
          status: "pending",
        },
      });
    }

    if (body.paymentPlanIds && body.paymentPlanIds.length > 0) {
      await this.prisma.productPaymentPlan.createMany({
        data: body.paymentPlanIds.map((paymentPlanId) => ({
          productId: product.id,
          paymentPlanId,
        })),
        skipDuplicates: true,
      });
    }

    await this.audit.write({
      actor,
      ip,
      action: "CREATE_PRODUCT",
      entityKind: "Product",
      entityId: product.id,
      newValue: {
        titleFa: product.titleFa,
        priceToman: Number(product.priceToman),
        paymentPlanIds: body.paymentPlanIds,
        useCustomShipping: product.useCustomShipping,
        shippingMethods: product.shippingMethods.map(method => ({ ...method, baseCostToman: Number(method.baseCostToman) })),
      },
    });
    return {
      ...contentFields(product),
      paymentPlanIds: body.paymentPlanIds ?? [],
    };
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

    if (['minPlayers', 'maxPlayers', 'minPlaytimeMin', 'maxPlaytimeMin'].some((key) => key in body)) {
      validateRanges({ ...existing, ...body });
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
    if (isPublisherOnly(actor)) delete (data as Record<string, unknown>).robots;
    else if (body.robots !== undefined) data.robots = normalizeRobots(body.robots);
    if (body.categories !== undefined) data.categoryNames = [...new Set(body.categories)];
    if (body.mechanisms !== undefined) data.mechanismNames = [...new Set(body.mechanisms)];
    if (publisherReassign) data.publisher = publisherReassign;

    if (isPublisherOnly(actor)) {
      data.status = "draft";
    }

    const product = await withUniqueConflict("محصول", () => this.prisma.$transaction(async (tx) => {
      if (body.slug && body.slug !== existing.slug) {
        const reserved = await tx.productSlug.findUnique({ where: { slug: body.slug } });
        if (reserved && reserved.productId !== id) throw new ConflictException('این آدرس به محصول دیگری تعلق دارد یا آدرس قدیمی آن است.');
        if (!reserved) await tx.productSlug.create({ data: { slug: body.slug, productId: id } });
        await tx.productSlug.upsert({ where: { slug: existing.slug }, create: { slug: existing.slug, productId: id }, update: {} });
      }
      // Updating the parent first serializes concurrent shipping edits on its row.
      const updated = await tx.product.update({ where: { id }, data: { ...data, updatedAt: new Date() } });
      if (body.useCustomShipping !== undefined || body.shippingMethods !== undefined) {
        await syncProductShipping(tx, id, updated.useCustomShipping, body.shippingMethods);
      }
      return { ...updated, shippingMethods: await tx.shippingMethod.findMany({
        where: { productId: id, isActive: true }, orderBy: { baseCostToman: "asc" },
      }) };
    }));

    if (isPublisherOnly(actor) && actor.publisherId) {
      const existingReq = await this.prisma.approvalRequest.findFirst({
        where: { entityKind: "Product", entityId: id, status: "pending" },
      });
      if (existingReq) {
        await this.prisma.approvalRequest.update({
          where: { id: existingReq.id },
          data: {
            proposedChanges: { status: "active" },
            reviewedAt: null,
            reviewerId: null,
            reviewNote: null,
          },
        });
      } else {
        await this.prisma.approvalRequest.create({
          data: {
            publisherId: actor.publisherId,
            requesterId: actor.id,
            entityKind: "Product",
            entityId: id,
            proposedChanges: { status: "active" },
            status: "pending",
          },
        });
      }
    } else if (!isPublisherOnly(actor) && data.status === "active") {
      await this.prisma.approvalRequest.updateMany({
        where: { entityKind: "Product", entityId: id, status: "pending" },
        data: {
          status: "approved",
          reviewerId: actor.id,
          reviewedAt: new Date(),
          reviewNote: "تأیید نهایی و فعال‌سازی توسط مدیر",
        },
      });
    }

    if (body.paymentPlanIds !== undefined) {
      await this.prisma.productPaymentPlan.deleteMany({
        where: { productId: id },
      });
      if (body.paymentPlanIds.length > 0) {
        await this.prisma.productPaymentPlan.createMany({
          data: body.paymentPlanIds.map((paymentPlanId) => ({
            productId: id,
            paymentPlanId,
          })),
          skipDuplicates: true,
        });
      }
    }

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
        priceToman: Number(existing.priceToman),
        status: existing.status,
        titleFa: existing.titleFa,
        publisherId: existing.publisherId,
        cashbackPercent: existing.cashbackPercent,
        useCustomShipping: existing.useCustomShipping,
      },
      newValue: {
        priceToman: Number(product.priceToman),
        status: product.status,
        titleFa: product.titleFa,
        publisherId: product.publisherId,
        cashbackPercent: product.cashbackPercent,
        useCustomShipping: product.useCustomShipping,
        shippingMethods: product.shippingMethods.map(method => ({ ...method, baseCostToman: Number(method.baseCostToman) })),
        paymentPlanIds: body.paymentPlanIds,
      },
    });

    const updatedPlanIds =
      body.paymentPlanIds !== undefined
        ? body.paymentPlanIds
        : (
            await this.prisma.productPaymentPlan.findMany({
              where: { productId: id },
              select: { paymentPlanId: true },
            })
          ).map((p) => p.paymentPlanId);

    return {
      ...contentFields(product),
      paymentPlanIds: updatedPlanIds,
    };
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
