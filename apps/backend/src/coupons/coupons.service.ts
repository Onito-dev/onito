import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  CreateCouponBody,
  UpdateCouponBody,
} from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";
import { withUniqueConflict } from "../common/utils/prisma-errors";

/** Mass-assignment whitelist — never trust the client beyond these fields. */
/** Mass-assignment whitelist — never trust the client beyond these fields. */
const COUPON_FIELDS = [
  "code", "kind", "value", "minPurchaseToman", "maxDiscountToman",
  "usageLimit", "startsAt", "expiresAt", "isActive",
] as const;

const COUPON_INCLUDE = { restrictions: true } satisfies Prisma.CouponInclude;

function pick<T>(body: Record<string, unknown>, fields: readonly string[]): T {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (body[f] !== undefined) out[f] = body[f];
  }
  return out as T;
}

/** What an order line looks like for restriction matching. */
export interface CouponOrderLine {
  productId: string;
  campaignId?: string | null;
}

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async list(query: Record<string, unknown>) {
    const params = parsePagination(query);

    const where: Prisma.CouponWhereInput = {};
    if (params.search) where.code = contains(params.search);
    if (typeof query.kind === "string" && query.kind) where.kind = query.kind;
    if (query.isActive === "true") where.isActive = true;
    if (query.isActive === "false") where.isActive = false;

    const [data, total] = await Promise.all([
      this.prisma.coupon.findMany({
        where,
        orderBy: params.orderBy as Prisma.CouponOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: COUPON_INCLUDE,
      }),
      this.prisma.coupon.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async get(id: string) {
    const coupon = await this.prisma.coupon.findUnique({
      where: { id },
      include: COUPON_INCLUDE,
    });
    if (!coupon) throw new NotFoundException("کد تخفیف یافت نشد.");
    return coupon;
  }

  async create(body: CreateCouponBody, actor: AuthUser, ip?: string) {
    const data = pick<Prisma.CouponCreateInput>(
      body as unknown as Record<string, unknown>,
      COUPON_FIELDS
    );
    data.code = (body.code || "").trim().toUpperCase();

    if (body.restrictions?.length) {
      data.restrictions = { create: body.restrictions };
    }

    // `code` is unique: a duplicate must be a 409 with a readable message, not a
    // raw Prisma constraint error bubbling up as a 500.
    const coupon = await withUniqueConflict(
      "کد تخفیف",
      () => this.prisma.coupon.create({ data }),
      `کد تخفیف «${data.code}» قبلاً استفاده شده است.`,
    );
    await this.audit.write({
      actor,
      ip,
      action: "CREATE_COUPON",
      entityKind: "Coupon",
      entityId: coupon.id,
      newValue: { code: coupon.code, kind: coupon.kind, value: coupon.value },
    });
    return coupon;
  }

  async update(id: string, body: UpdateCouponBody, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("کد تخفیف یافت نشد.");

    const data = pick<Prisma.CouponUpdateInput>(
      body as unknown as Record<string, unknown>,
      COUPON_FIELDS
    );
    if (body.code !== undefined) data.code = body.code.trim().toUpperCase();

    // Restrictions are replaced wholesale when provided.
    if (body.restrictions) {
      data.restrictions = {
        deleteMany: {},
        create: body.restrictions,
      };
    }

    const coupon = await withUniqueConflict(
      "کد تخفیف",
      () => this.prisma.coupon.update({ where: { id }, data }),
      "کد تخفیف جدید قبلاً استفاده شده است.",
    );
    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_COUPON",
      entityKind: "Coupon",
      entityId: id,
      previousValue: { code: existing.code, isActive: existing.isActive },
      newValue: { code: coupon.code, isActive: coupon.isActive },
    });
    return coupon;
  }

  /** Soft delete — deactivates the coupon so history/usage stays intact. */
  async remove(id: string, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("کد تخفیف یافت نشد.");

    const coupon = await this.prisma.coupon.update({
      where: { id },
      data: { isActive: false },
    });
    await this.audit.write({
      actor,
      ip,
      action: "DELETE_COUPON",
      entityKind: "Coupon",
      entityId: id,
      previousValue: { isActive: existing.isActive },
      newValue: { isActive: coupon.isActive },
    });
    return coupon;
  }

  /**
   * Shared validation core: loads the coupon, checks dates / usage / minimum
   * purchase / restriction scopes and computes the discount. Never touches the
   * usage counter. Throws with a Persian message when the code is invalid or
   * does not apply to the cart.
   */
  private async loadAndValidate(
    code: string,
    customerId: string,
    lines: CouponOrderLine[],
    totalItemsToman: bigint,
    db: Prisma.TransactionClient | PrismaService = this.prisma
  ): Promise<{
    coupon: NonNullable<Prisma.CouponGetPayload<{ include: { restrictions: true } }>>;
    discount: bigint;
  }> {
    const coupon = await db.coupon.findUnique({
      where: { code: code.trim().toUpperCase() },
      include: { restrictions: true },
    });
    if (!coupon || !coupon.isActive) {
      throw new BadRequestException("کد تخفیف نامعتبر است.");
    }

    const now = new Date();
    if (coupon.startsAt && coupon.startsAt > now) {
      throw new BadRequestException("کد تخفیف هنوز فعال نشده است.");
    }
    if (coupon.expiresAt && coupon.expiresAt < now) {
      throw new BadRequestException("کد تخفیف منقضی شده است.");
    }
    if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
      throw new BadRequestException("ظرفیت استفاده از این کد تخفیف تکمیل شده است.");
    }
    if (coupon.minPurchaseToman !== null && totalItemsToman < coupon.minPurchaseToman) {
      throw new BadRequestException("حداقل مبلغ خرید برای این کد تخفیف برقرار نیست.");
    }

    // Restriction scopes must match at least one cart line (or the customer).
    if (coupon.restrictions.length) {
      const productIds = lines.map((l) => l.productId);
      const campaignIds = lines
        .map((l) => l.campaignId)
        .filter((id): id is string => Boolean(id));

      let matched = false;
      for (const r of coupon.restrictions) {
        if (r.scope === "customer" && r.entityId === customerId) matched = true;
        if (r.scope === "product" && productIds.includes(r.entityId)) matched = true;
        if (r.scope === "campaign" && campaignIds.includes(r.entityId)) matched = true;
        if (r.scope === "category") {
          const link = await db.productCategory.findFirst({
            where: { productId: { in: productIds }, categoryId: r.entityId },
            select: { productId: true },
          });
          if (link) matched = true;
        }
        if (matched) break;
      }
      if (!matched) {
        throw new BadRequestException(
          "کد تخفیف برای این سبد خرید قابل استفاده نیست."
        );
      }
    }

    let discount: bigint;
    if (coupon.kind === "percentage") {
      discount = BigInt(
        Math.round(Number(totalItemsToman) * (Number(coupon.value) / 100))
      );
      if (coupon.maxDiscountToman !== null && discount > coupon.maxDiscountToman) {
        discount = coupon.maxDiscountToman;
      }
    } else {
      discount = BigInt(Math.round(Number(coupon.value)));
      if (discount > totalItemsToman) discount = totalItemsToman;
    }

    return { coupon, discount };
  }

  /**
   * Customer-facing pre-check (no usage consumed): validates the code against
   * a cart and returns the exact discount the order transaction will apply.
   */
  async validate(
    code: string,
    customerId: string,
    lines: CouponOrderLine[],
    totalItemsToman: bigint
  ): Promise<{ valid: true; code: string; discountToman: number }> {
    const { coupon, discount } = await this.loadAndValidate(
      code,
      customerId,
      lines,
      totalItemsToman
    );
    return {
      valid: true,
      code: coupon.code,
      discountToman: Number(discount),
    };
  }

  /**
   * Storefront pre-check: resolves the customer + server-side cart total the
   * same way OrdersService.create does (product.priceToman × quantity), then
   * validates without consuming usage. Throws a Persian message on failure.
   */
  async validateForCustomer(
    body: {
      code: string;
      items: {
        productId: string;
        campaignId?: string;
        campaignTierId?: string;
        quantity: number;
        addons?: { addonId: string; quantity: number }[];
      }[];
    },
    user: AuthUser
  ) {
    const customer = await this.prisma.customer.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!customer) {
      throw new BadRequestException("پروفایل مشتری یافت نشد.");
    }

    const productIds = [...new Set(body.items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, status: "active" },
      select: { id: true, priceToman: true },
    });
    if (products.length !== productIds.length) {
      throw new BadRequestException("یک یا چند محصول نامعتبر یا غیرفعال است.");
    }
    const priceById = new Map(products.map((p) => [p.id, p.priceToman]));

    // Campaign tiers: same rule as OrdersService.create — the tier must exist,
    // and when a campaign is stated it must own the tier.
    const tierIds = [
      ...new Set(
        body.items
          .map((i) => i.campaignTierId)
          .filter((id): id is string => Boolean(id))
      ),
    ];
    const tierById = new Map<string, bigint>();
    if (tierIds.length) {
      const tiers = await this.prisma.campaignTier.findMany({
        where: { id: { in: tierIds } },
        select: { id: true, campaignId: true, priceToman: true },
      });
      if (tiers.length !== tierIds.length) {
        throw new BadRequestException("تیِر کمپین نامعتبر است.");
      }
      for (const t of tiers) tierById.set(t.id, t.priceToman);
      for (const i of body.items) {
        if (!i.campaignTierId || !i.campaignId) continue;
        const tier = tiers.find((t) => t.id === i.campaignTierId);
        if (tier && tier.campaignId !== i.campaignId) {
          throw new BadRequestException("تیِر به این کمپین تعلق ندارد.");
        }
      }
    }

    // Price every line exactly as the order transaction does: the tier price
    // overrides the product price, add-ons are resolved from the product's
    // active add-ons and charged ONCE per line (not per unit). Ignoring tiers
    // and add-ons here made the shown discount — and the min-purchase test —
    // disagree with the discount the order would actually apply.
    let totalItemsToman = 0n;
    for (const i of body.items) {
      const unitPrice =
        tierById.get(i.campaignTierId ?? "") ?? priceById.get(i.productId) ?? 0n;

      let addonsToman = 0n;
      if (i.addons?.length) {
        const addonIds = [...new Set(i.addons.map((a) => a.addonId))];
        const addons = await this.prisma.productAddon.findMany({
          where: { id: { in: addonIds }, productId: i.productId, isActive: true },
        });
        if (addons.length !== addonIds.length) {
          throw new BadRequestException("افزونهٔ نامعتبر برای این محصول.");
        }
        const addonById = new Map(addons.map((a) => [a.id, a]));
        for (const a of i.addons) {
          const addon = addonById.get(a.addonId);
          if (!addon) continue;
          addonsToman += addon.priceToman * BigInt(Math.max(1, a.quantity));
        }
      }

      totalItemsToman += unitPrice * BigInt(i.quantity) + addonsToman;
    }

    return this.validate(
      body.code,
      customer.id,
      body.items.map((i) => ({ productId: i.productId, campaignId: i.campaignId })),
      totalItemsToman
    );
  }

  /**
   * Server-side coupon validation + application, used by the orders domain
   * inside the order transaction (usage counter increments atomically).
   * Returns the discount in tomans; throws with a Persian message when the
   * code is invalid or does not apply to the cart.
   */
  async applyToOrder(
    code: string,
    customerId: string,
    lines: CouponOrderLine[],
    totalItemsToman: bigint,
    tx?: Prisma.TransactionClient
  ): Promise<bigint> {
    const db = tx ?? this.prisma;
    const { coupon, discount } = await this.loadAndValidate(
      code,
      customerId,
      lines,
      totalItemsToman,
      db
    );

    await db.coupon.update({
      where: { id: coupon.id },
      data: { usageCount: { increment: 1 } },
    });

    return discount;
  }
}
