import { getRewardActivity, usedRewardCoupons } from '../rewards/reward-activity';
import { earnedReward, progressFor, rewardAvailable } from '../rewards/reward-rules';
import { resolveProductEdition } from '@onito/shared-types';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  CreateCouponBody,
  UpdateCouponBody,
} from "@onito/shared-types";
import { DEFAULT_COUPON_APPLIES_TO } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";
import { withUniqueConflict } from "../common/utils/prisma-errors";

/**
 * Mass-assignment whitelist — never trust the client beyond these fields.
 * `publisherId` is deliberately absent: ownership comes from the caller's role
 * (a publisher is pinned to their own account, an admin may pick one or leave
 * the coupon public), never straight from the body.
 */
const COUPON_FIELDS = [
  "code", "kind", "value", "minPurchaseToman", "maxDiscountToman",
  "usageLimit", "perCustomerLimit", "appliesTo", "startsAt", "expiresAt",
  "isActive",
] as const;

const COUPON_INCLUDE = {
  restrictions: true,
  publisher: { select: { id: true, nameFa: true } },
} satisfies Prisma.CouponInclude;

function pick<T>(body: Record<string, unknown>, fields: readonly string[]): T {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (body[f] !== undefined) out[f] = body[f];
  }
  return out as T;
}

/**
 * What one order/cart line looks like to the coupon engine.
 *
 * `totalToman` is the line's server-computed total (tier price overrides the
 * product price, add-ons charged once per line) — the coupon never re-prices a
 * line, so the discount shown at checkout is exactly the discount the order
 * applies. `publisherId` decides whether a publisher-owned coupon may touch the
 * line, and the tags derived from `campaignId`/`installmentPlanId` decide
 * whether the coupon's `appliesTo` scopes cover it.
 */
export interface CouponOrderLine {
  productId: string;
  campaignId?: string | null;
  installmentPlanId?: string | null;
  publisherId: string;
  totalToman: bigint;
}

/**
 * Whether a coupon may discount one line.
 *
 * A line has two independent properties: WHAT it is — `preorder` for a campaign
 * line, `product` for a ready one (mutually exclusive) — and HOW it is paid —
 * `installment` when a payment plan is attached. The coupon's `appliesTo` is
 * read as: the line's kind is listed (every ready-product code covers ready
 * lines, a pre-order code covers campaign lines), OR the line pays through a
 * plan and `installment` is listed.
 *
 * The kinds are deliberately exclusive: treating `product` as a tag on every
 * line (it is, literally, a product line) made a «ready products only» code
 * silently cover pre-orders, which is exactly what the scope is meant to
 * prevent. `installment` stays a modifier, so a code for ready products still
 * applies when the buyer pays that ready product in installments.
 */
function lineMatchesScopes(line: CouponOrderLine, allowed: string[]): boolean {
  const kind = line.campaignId ? "preorder" : "product";
  if (allowed.includes(kind)) return true;
  return Boolean(line.installmentPlanId) && allowed.includes("installment");
}

/**
 * Read `coupons.applies_to`. A malformed/missing value falls back to the
 * default (all three) so legacy rows keep working; an explicitly empty array
 * is honored as written — nothing matches — instead of silently widening the
 * coupon's reach.
 */
function parseAppliesTo(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_COUPON_APPLIES_TO];
  return raw.filter((v): v is string => typeof v === "string");
}

/** True when the caller is a publisher role bound to a publisher account. */
function isPublisher(user: AuthUser): boolean {
  return Boolean(user.publisherId && user.roles.includes("publisher"));
}

interface LoadedCoupon {
  coupon: NonNullable<Prisma.CouponGetPayload<{ include: { restrictions: true } }>>;
  allowedTags: string[];
  discount: bigint;
  /** Sum of the line totals the discount was computed from. */
  baseToman: bigint;
}

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);

    const where: Prisma.CouponWhereInput = { rewardClaim: { is: null } };
    if (params.search) where.code = contains(params.search);
    if (typeof query.kind === "string" && query.kind) where.kind = query.kind;
    if (query.isActive === "true") where.isActive = true;
    if (query.isActive === "false") where.isActive = false;

    // Visibility: a publisher only ever sees the codes they own. An admin sees
    // every code and may filter by owner — `publisherId=none` or `owner=public`
    // lists the public (admin-created) ones, `owner=publisher` the rest.
    if (isPublisher(user)) {
      where.publisherId = user.publisherId;
    } else if (typeof query.publisherId === "string" && query.publisherId) {
      where.publisherId = query.publisherId === "none" ? null : query.publisherId;
    } else if (query.owner === "public") {
      where.publisherId = null;
    } else if (query.owner === "publisher") {
      where.publisherId = { not: null };
    }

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

  async get(id: string, user: AuthUser) {
    const coupon = await this.prisma.coupon.findUnique({
      where: { id, rewardClaim: { is: null } },
      include: COUPON_INCLUDE,
    });
    if (!coupon) throw new NotFoundException("کد تخفیف یافت نشد.");
    if (isPublisher(user) && coupon.publisherId !== user.publisherId) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }
    return coupon;
  }

  /**
   * Validate that every restriction the caller wants to write is one they are
   * allowed to use AND points at a real row:
   *
   * - A publisher may only restrict to their OWN products/campaigns, may use
   *   global categories, and may NOT single out a customer (that is an
   *   admin-only, cross-publisher power).
   * - An admin may use every scope, but a restriction pointing at a missing
   *   row is refused outright — a dangling restriction silently makes a coupon
   *   unusable, which is exactly the bug this validation exists to prevent.
   */
  private async assertRestrictionsAllowed(
    restrictions: Array<{ scope: string; entityId: string }>,
    publisherId: string | null,
  ): Promise<void> {
    if (!restrictions.length) return;
    const seen = new Set<string>();
    for (const r of restrictions) {
      const key = `${r.scope}:${r.entityId}`;
      if (seen.has(key)) continue;
      seen.add(key);

      if (r.scope === "product") {
        const product = await this.prisma.product.findUnique({
          where: { id: r.entityId },
          select: { publisherId: true },
        });
        if (!product) {
          throw new BadRequestException("محصول انتخاب‌شده برای محدودیت کد تخفیف یافت نشد.");
        }
        if (publisherId && product.publisherId !== publisherId) {
          throw new ForbiddenException(
            "کد تخفیف ناشر فقط می‌تواند به محصولات خودِ ناشر محدود شود."
          );
        }
      } else if (r.scope === "campaign") {
        const campaign = await this.prisma.campaign.findUnique({
          where: { id: r.entityId },
          select: { publisherId: true },
        });
        if (!campaign) {
          throw new BadRequestException("کمپین انتخاب‌شده برای محدودیت کد تخفیف یافت نشد.");
        }
        if (publisherId && campaign.publisherId !== publisherId) {
          throw new ForbiddenException(
            "کد تخفیف ناشر فقط می‌تواند به کمپین‌های خودِ ناشر محدود شود."
          );
        }
      } else if (r.scope === "category") {
        if (publisherId) continue; // categories are shared reference data
        const category = await this.prisma.category.findUnique({
          where: { id: r.entityId },
          select: { id: true },
        });
        if (!category) {
          throw new BadRequestException("دسته‌بندی انتخاب‌شده برای محدودیت کد تخفیف یافت نشد.");
        }
      } else if (r.scope === "customer") {
        // A publisher-owned code may not single out a customer. The rule keys on
        // the COUPON's owner, not on who is asking: the publisher panel has no
        // customer picker, so its edit form would silently DROP such a
        // restriction on the next save. Refusing it here — with a message that
        // says so — is what keeps a published coupon's scope from changing by
        // accident, including when an admin edits a publisher's code.
        if (publisherId) {
          throw new ForbiddenException(
            "این کد تخفیف به یک ناشر تعلق دارد؛ محدودسازی به مشتری خاص فقط برای کدهای عمومی امکان‌پذیر است."
          );
        }
        const customer = await this.prisma.customer.findUnique({
          where: { id: r.entityId },
          select: { id: true },
        });
        if (!customer) {
          throw new BadRequestException("مشتری انتخاب‌شده برای محدودیت کد تخفیف یافت نشد.");
        }
      } else {
        throw new BadRequestException("نوع محدودیت کد تخفیف نامعتبر است.");
      }
    }
  }

  /** Shares must be a non-empty, de-duplicated subset of the known scopes. */
  private normalizeAppliesTo(raw: unknown): string[] {
    if (!Array.isArray(raw)) {
      throw new BadRequestException("نوع کد تخفیف نامعتبر است.");
    }
    const known = new Set<string>(DEFAULT_COUPON_APPLIES_TO);
    const allowed = [...new Set(raw.filter((v): v is string => typeof v === "string"))];
    const bad = allowed.find((v) => !known.has(v));
    if (bad) throw new BadRequestException("نوع کد تخفیف نامعتبر است.");
    if (!allowed.length) {
      throw new BadRequestException(
        "حداقل یکی از موارد «محصولات آماده»، «پیش‌خرید» یا «اقساط» را انتخاب کنید."
      );
    }
    return allowed;
  }

  async create(body: CreateCouponBody, actor: AuthUser, ip?: string) {
    const publisherIsActor = isPublisher(actor);
    const data = pick<Prisma.CouponCreateInput>(
      body as unknown as Record<string, unknown>,
      COUPON_FIELDS
    );
    data.code = (body.code || "").trim().toUpperCase();
    if (data.appliesTo !== undefined) {
      data.appliesTo = this.normalizeAppliesTo(body.appliesTo);
    }

    // Ownership: a publisher can never mint a public code (or one for someone
    // else); only an admin may leave it public or attach it to a publisher.
    if (publisherIsActor) {
      if (body.publisherId && body.publisherId !== actor.publisherId) {
        throw new ForbiddenException("دسترسی غیرمجاز.");
      }
      data.publisher = { connect: { id: actor.publisherId as string } };
    } else if (body.publisherId) {
      const publisher = await this.prisma.publisher.findUnique({
        where: { id: body.publisherId },
        select: { id: true },
      });
      if (!publisher) throw new BadRequestException("ناشر انتخاب‌شده یافت نشد.");
      data.publisher = { connect: { id: body.publisherId } };
    }

    const ownerPublisherId = publisherIsActor ? (actor.publisherId as string) : (body.publisherId ?? null);
    if (body.restrictions?.length) {
      await this.assertRestrictionsAllowed(body.restrictions, ownerPublisherId);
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
      newValue: {
        code: coupon.code,
        kind: coupon.kind,
        value: coupon.value,
        publisherId: coupon.publisherId,
      },
    });
    return coupon;
  }

  async update(id: string, body: UpdateCouponBody, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.coupon.findUnique({ where: { id, rewardClaim: { is: null } } });
    if (!existing) throw new NotFoundException("کد تخفیف یافت نشد.");

    // Publisher isolation: publishers only edit their own codes.
    if (isPublisher(actor) && existing.publisherId !== actor.publisherId) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }

    const data = pick<Prisma.CouponUpdateInput>(
      body as unknown as Record<string, unknown>,
      COUPON_FIELDS
    );
    if (body.code !== undefined) data.code = body.code.trim().toUpperCase();
    if (data.appliesTo !== undefined) {
      data.appliesTo = this.normalizeAppliesTo(body.appliesTo);
    }

    // Ownership is not transferable through an update: a publisher keeps their
    // own coupons, and an admin must not be able to turn a publisher's code
    // into a public one (or vice versa) by accident.
    if (body.publisherId !== undefined) {
      const target = isPublisher(actor) ? (actor.publisherId as string) : body.publisherId;
      if (target !== existing.publisherId) {
        throw new BadRequestException(
          "مالکیت کد تخفیف قابل تغییر نیست؛ برای تغییر مالکیت یک کد جدید بسازید."
        );
      }
    }

    // Restrictions are replaced wholesale when provided.
    if (body.restrictions) {
      await this.assertRestrictionsAllowed(body.restrictions, existing.publisherId);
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

  /**
   * Hard delete — removes the code together with its restrictions and
   * redemption rows (both FKs cascade).
   *
   * Order history is unaffected: an order stores the code as plain text in its
   * own `coupon_code` column (no FK), so past receipts keep showing the code
   * and the discount they were sold with. Use the edit form's `isActive`
   * toggle when a code should only stop working but stay visible.
   */
  async remove(id: string, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.coupon.findUnique({ where: { id, rewardClaim: { is: null } } });
    if (!existing) throw new NotFoundException("کد تخفیف یافت نشد.");

    // Publisher isolation: publishers only delete their own codes.
    if (isPublisher(actor) && existing.publisherId !== actor.publisherId) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }

    await this.prisma.coupon.delete({ where: { id } });
    await this.audit.write({
      actor,
      ip,
      action: "DELETE_COUPON",
      entityKind: "Coupon",
      entityId: id,
      previousValue: {
        code: existing.code,
        kind: existing.kind,
        value: existing.value,
        publisherId: existing.publisherId,
        usageCount: existing.usageCount,
        isActive: existing.isActive,
      },
    });
    return existing;
  }

  // ── Validation / application ────────────────────────────────────────────

  /**
   * The shared validation core. Loads the coupon, checks dates / global usage /
   * per-buyer usage / minimum purchase, narrows the cart to the lines the
   * coupon is actually allowed to discount, and computes the discount on THAT
   * subtotal. Never writes anything (see `consume`).
   */
  private async loadAndValidate(
    code: string,
    customerId: string,
    lines: CouponOrderLine[],
    db: Prisma.TransactionClient | PrismaService = this.prisma
  ): Promise<LoadedCoupon> {
    const coupon = await db.coupon.findUnique({
      where: { code: code.trim().toUpperCase() },
      include: {
        ...COUPON_INCLUDE,
        rewardClaim: { select: { userId: true, medal: true } },
      },
    });
    if (!coupon || !coupon.isActive) {
      throw new BadRequestException("کد تخفیف نامعتبر است.");
    }

    const now = new Date();
    if (coupon.rewardClaim) {
      const { medal, userId } = coupon.rewardClaim;
      const belongsToCustomer = coupon.restrictions.some(restriction =>
        restriction.scope === "customer" && restriction.entityId === customerId);
      if (!belongsToCustomer || !rewardAvailable(medal, now)) {
        throw new BadRequestException("کد جایزه در دسترس نیست.");
      }
      const activity = await getRewardActivity(db, userId);
      if (!earnedReward(progressFor(medal, activity.count))) {
        throw new BadRequestException("شرایط استفاده از این جایزه برقرار نیست.");
      }
      if ((await usedRewardCoupons(db, [coupon.id])).has(coupon.id)) {
        throw new BadRequestException("این کد جایزه قبلاً استفاده شده است.");
      }
    }
    if (coupon.startsAt && coupon.startsAt > now) {
      throw new BadRequestException("کد تخفیف هنوز فعال نشده است.");
    }
    if (coupon.expiresAt && coupon.expiresAt < now) {
      throw new BadRequestException("کد تخفیف منقضی شده است.");
    }
    if (!coupon.rewardClaim && coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
      throw new BadRequestException("ظرفیت استفاده از این کد تخفیف تکمیل شده است.");
    }
    if (!coupon.rewardClaim && coupon.perCustomerLimit !== null) {
      const used = await db.couponRedemption.count({
        where: { couponId: coupon.id, customerId },
      });
      if (used >= coupon.perCustomerLimit) {
        throw new BadRequestException(
          coupon.perCustomerLimit === 1
            ? "شما قبلاً از این کد تخفیف استفاده کرده‌اید."
            : `شما سهمیهٔ استفاده از این کد تخفیف (${coupon.perCustomerLimit} بار) را مصرف کرده‌اید.`
        );
      }
    }

    const allowedTags = parseAppliesTo(coupon.appliesTo);

    // A publisher-owned code never reaches another publisher's lines; a public
    // code (publisherId null) reaches every line its scopes cover.
    const scoped = lines.filter((line) => {
      if (coupon.publisherId && line.publisherId !== coupon.publisherId) return false;
      return lineMatchesScopes(line, allowedTags);
    });

    if (!scoped.length) {
      if (coupon.publisherId && coupon.publisher) {
        throw new BadRequestException(
          `این کد تخفیف فقط روی محصولات ناشر «${coupon.publisher.nameFa}» قابل استفاده است.`
        );
      }
      throw new BadRequestException(
        "کد تخفیف برای نوع اقلام این سبد خرید قابل استفاده نیست."
      );
    }

    let eligible = scoped;
    if (coupon.restrictions.length) {
      // A customer-scoped restriction targets the buyer, not the items: when it
      // matches, every (already scoped) line counts. Otherwise the discount is
      // computed on the lines the product/campaign/category restrictions name.
      const customerMatch = coupon.restrictions.some(
        (r) => r.scope === "customer" && r.entityId === customerId
      );
      if (!customerMatch) {
        const productIds = new Set(
          coupon.restrictions.filter((r) => r.scope === "product").map((r) => r.entityId)
        );
        const campaignIds = new Set(
          coupon.restrictions.filter((r) => r.scope === "campaign").map((r) => r.entityId)
        );
        const categoryIds = [
          ...new Set(
            coupon.restrictions.filter((r) => r.scope === "category").map((r) => r.entityId)
          ),
        ];
        let categoryProducts = new Set<string>();
        if (categoryIds.length) {
          const links = await db.productCategory.findMany({
            where: {
              productId: { in: [...new Set(scoped.map((l) => l.productId))] },
              categoryId: { in: categoryIds },
            },
            select: { productId: true },
          });
          categoryProducts = new Set(links.map((l) => l.productId));
        }
        eligible = scoped.filter(
          (line) =>
            productIds.has(line.productId) ||
            categoryProducts.has(line.productId) ||
            (line.campaignId ? campaignIds.has(line.campaignId) : false)
        );
        if (!eligible.length) {
          throw new BadRequestException("کد تخفیف برای اقلام این سبد خرید قابل استفاده نیست.");
        }
      }
    }

    const baseToman = eligible.reduce((sum, line) => sum + line.totalToman, 0n);
    if (coupon.minPurchaseToman !== null && baseToman < coupon.minPurchaseToman) {
      throw new BadRequestException("حداقل مبلغ خرید برای این کد تخفیف برقرار نیست.");
    }

    let discount: bigint;
    if (coupon.kind === "percentage") {
      discount = BigInt(
        Math.round(Number(baseToman) * (Number(coupon.value) / 100))
      );
      if (coupon.maxDiscountToman !== null && discount > coupon.maxDiscountToman) {
        discount = coupon.maxDiscountToman;
      }
    } else {
      discount = BigInt(Math.round(Number(coupon.value)));
    }
    // A coupon never makes a line negative.
    if (discount > baseToman) discount = baseToman;

    return { coupon, allowedTags, discount, baseToman };
  }

  /**
   * Customer-facing pre-check (no usage consumed, no lock): validates the code
   * against a cart and returns the exact discount the order transaction will
   * apply.
   */
  async validate(
    code: string,
    customerId: string,
    lines: CouponOrderLine[]
  ): Promise<{ valid: true; code: string; discountToman: number }> {
    const { coupon, discount } = await this.loadAndValidate(code, customerId, lines);
    return {
      valid: true,
      code: coupon.code,
      discountToman: Number(discount),
    };
  }

  /**
   * Order-time step 1: validate and COMPUTE the discount inside the caller's
   * transaction, taking a row lock on the coupon.
   *
   * The lock is what makes the limits exact: the global counter and the
   * per-buyer redemption rows are checked and then written by `consume` while
   * every other order touching the same coupon waits. Without it two
   * simultaneous orders could both read "0 uses so far" and both succeed on a
   * one-use-per-customer code.
   */
  async prepareForOrder(
    input: {
      code: string;
      customerId: string;
      lines: CouponOrderLine[];
    },
    tx: Prisma.TransactionClient
  ): Promise<{ couponId: string; code: string; discount: bigint }> {
    // Lock first, then read: the checks below must see the state no other
    // concurrent order can change until this transaction commits.
    const found = await tx.coupon.findUnique({
      where: { code: input.code.trim().toUpperCase() },
      select: { id: true },
    });
    if (found) {
      await tx.$queryRaw`SELECT id FROM "coupons" WHERE id = ${found.id}::uuid FOR UPDATE`;
    }
    const { coupon, discount } = await this.loadAndValidate(
      input.code,
      input.customerId,
      input.lines,
      tx
    );
    return { couponId: coupon.id, code: coupon.code, discount };
  }

  /**
   * Order-time step 2: record the application. Runs AFTER the order row exists
   * (so the redemption can name the order) but inside the SAME transaction as
   * `prepareForOrder`, which still holds the coupon's row lock.
   */
  async consume(
    input: {
      couponId: string;
      customerId: string;
      orderId: string;
    },
    tx: Prisma.TransactionClient
  ): Promise<void> {
    await tx.coupon.update({
      where: { id: input.couponId },
      data: { usageCount: { increment: 1 } },
    });
    await tx.couponRedemption.create({
      data: {
        couponId: input.couponId,
        customerId: input.customerId,
        orderId: input.orderId,
      },
    });
  }

  /**
   * Storefront pre-check: resolves the customer + the server-side cart total the
   * same way OrdersService.create does (product.priceToman × quantity, tier
   * price overriding it, add-ons charged once per line), then validates without
   * consuming usage. Throws a Persian message on failure.
   *
   * Line kinds travel too: a campaign line is tagged `preorder` and a line with
   * an installment plan is tagged `installment`, so a code scoped to pre-orders
   * or installments matches exactly the lines the order would discount.
   *
   * A legacy cart may still carry a CAMPAIGN id in `productId` (older storefront
   * builds fell back to it). When the id is not a product but a stated campaign
   * exists, the campaign's linked product is resolved instead of failing the
   * whole validation with «محصول نامعتبر».
   */
  async validateForCustomer(
    body: {
      code: string;
      items: {
        productId: string;
        campaignId?: string;
        campaignTierId?: string;
      editionId?: string;
        installmentPlanId?: string;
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

    const lines = await this.resolveOrderLines(body.items);
    return this.validate(body.code, customer.id, lines);
  }

  /**
   * Turn storefront cart lines into server-priced coupon lines. Shared by the
   * pre-check; `OrdersService.create` builds the same shape from its own
   * already-validated items.
   */
  async resolveOrderLines(
    items: Array<{
      productId: string;
      campaignId?: string;
      campaignTierId?: string;
      editionId?: string;
      installmentPlanId?: string;
      quantity: number;
      addons?: { addonId: string; quantity: number }[];
    }>
  ): Promise<CouponOrderLine[]> {
    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, status: "active" },
      select: { id: true, priceToman: true, payload: true, publisherId: true },
    });
    const productById = new Map(products.map((p) => [p.id, p]));

    // Legacy/defensive resolution: a campaign id where a product id belongs.
    const campaignRefs = [
      ...new Set(
        items
          .filter((i) => !productById.has(i.productId))
          .map((i) => i.campaignId || i.productId)
          .filter(Boolean)
      ),
    ];
    if (campaignRefs.length) {
      const campaigns = await this.prisma.campaign.findMany({
        where: { id: { in: campaignRefs } },
        select: {
          id: true,
          productId: true,
          product: { select: { id: true, priceToman: true, payload: true, publisherId: true, status: true } },
        },
      });
      for (const c of campaigns) {
        if (c.product?.status === "active") productById.set(c.id, {
          id: c.product.id,
          priceToman: c.product.priceToman,
          payload: c.product.payload,
          publisherId: c.product.publisherId,
        });
      }
    }

    const tierIds = [
      ...new Set(
        items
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
      for (const i of items) {
        if (!i.campaignTierId || !i.campaignId) continue;
        const tier = tiers.find((t) => t.id === i.campaignTierId);
        if (tier && tier.campaignId !== i.campaignId) {
          throw new BadRequestException("تیِر به این کمپین تعلق ندارد.");
        }
      }
    }

    // Installment plans must exist and be active — otherwise this line would be
    // priced as an installment line while the order refuses the plan.
    const planIds = [
      ...new Set(
        items
          .map((i) => i.installmentPlanId)
          .filter((id): id is string => Boolean(id))
      ),
    ];
    if (planIds.length) {
      const plans = await this.prisma.paymentPlan.findMany({
        where: { id: { in: planIds }, isActive: true, isOrderSpecific: false },
        select: { id: true },
      });
      if (plans.length !== planIds.length) {
        throw new BadRequestException("طرح پرداخت اقساطی نامعتبر است.");
      }
    }

    const lines: CouponOrderLine[] = [];
    for (const i of items) {
      // `productById` is keyed by product id AND by resolved campaign id (the
      // legacy cart case), so a campaign line finds its product here.
      const product = productById.get(i.productId) ??
        (i.campaignId ? productById.get(i.campaignId) : undefined);
      if (!product) {
        throw new BadRequestException("یک یا چند محصول نامعتبر یا غیرفعال است.");
      }
      const productId = product.id;

      let unitPrice = tierById.get(i.campaignTierId ?? "") ?? product.priceToman;
      try {
        const edition = resolveProductEdition(product.payload, i.editionId);
        if (edition) {
          if (i.campaignId || i.campaignTierId) throw new Error('نسخه و تیِر همزمان معتبر نیستند.');
          unitPrice += BigInt(edition.modifier);
          if (unitPrice < 0n) throw new Error('قیمت نسخه نامعتبر است.');
        }
      } catch (error) { throw new BadRequestException((error as Error).message); }

      let addonsToman = 0n;
      if (i.addons?.length) {
        const addonIds = [...new Set(i.addons.map((a) => a.addonId))];
        const addons = await this.prisma.productAddon.findMany({
          where: { id: { in: addonIds }, productId, isActive: true },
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

      lines.push({
        productId,
        campaignId: i.campaignId ?? null,
        installmentPlanId: i.installmentPlanId ?? null,
        publisherId: product.publisherId,
        totalToman: unitPrice * BigInt(i.quantity) + addonsToman,
      });
    }
    return lines;
  }
}
