import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  CreateCampaignBody,
  UpdateCampaignBody,
} from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";
import { withUniqueConflict } from "../common/utils/prisma-errors";

/**
 * Mass-assignment whitelist — only these top-level fields can be written via
 * the API. Nested relations (tiers, stretchGoals, updates, faqs) are handled
 * explicitly so the caller can never touch publisherId/productId after create.
 */
const CAMPAIGN_UPDATE_FIELDS = [
  "slug", "titleFa", "titleEn", "summaryFa", "storyFa", "heroBannerUrl",
  "prototypeUrls", "videoUrl", "goalToman", "raisedToman", "basePriceToman",
  "earlyBirdPriceToman", "earlyBirdLimit", "minimumOrder", "maximumCapacity",
  "targetQuotaCount", "quotaReachedManually", "startDate", "endDate", "estimatedDelivery", "status",
  "installmentSupported", "minAdvanceDepositPercent", "risksFa",
  // Per-product cashback mirror — accepted in the whitelist but ALWAYS
  // overwritten from the linked product below, never taken from the body.
  "cashbackPercent",
  // Pre-order page copy (نحوه سفارش / روند تولید / روند حدنصاب تولید)
  "orderingGuideFa", "productionProcessFa", "productionTargetFa", "termsFa",
] as const;

/**
 * Field whitelists for the nested relations. `id` is deliberately absent: it is
 * only ever used to MATCH an existing row, never written.
 */
const NESTED_FIELDS = {
  tiers: ["titleFa", "titleEn", "priceToman", "pledgeAmountToman", "originalPriceToman", "descriptionFa", "includesFa", "estimatedDelivery", "limitCount", "isFeatured", "sortOrder"],
  stretchGoals: ["amountToman", "titleFa", "descriptionFa", "sortOrder"],
  updates: ["titleFa", "contentFa", "imageUrls", "videoUrl", "productionStage", "isBackersOnly", "publishedAt"],
  faqs: ["questionFa", "answerFa", "sortOrder"],
} as const;

/**
 * Build an id-aware nested write for an update.
 *
 * Rows whose `id` already belongs to the parent are UPDATED in place, so
 * counters and references survive: a tier keeps its `backersCount` and the
 * order items that point at it, and a stretch goal keeps `isUnlocked`.
 * Entries without a known id are created; existing rows the payload no longer
 * lists are deleted. A payload with no ids at all keeps the previous
 * "replace everything" behaviour.
 */
function syncNested(
  incoming: ReadonlyArray<Record<string, unknown>>,
  existingIds: string[],
  fields: readonly string[]
): Record<string, unknown> {
  const known = new Set(existingIds);
  const update: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
  const create: Array<Record<string, unknown>> = [];
  const keptIds: string[] = [];

  for (const item of incoming) {
    const id = typeof item.id === "string" ? item.id : undefined;
    const data = pick<Record<string, unknown>>(item, fields);
    if (id && known.has(id)) {
      update.push({ where: { id }, data });
      keptIds.push(id);
    } else {
      create.push(data);
    }
  }

  const nested: Record<string, unknown> = {};
  if (create.length) nested.create = create;
  if (update.length) nested.update = update;
  // Delete by exact id, never `notIn`, so this stays independent of the order
  // Prisma picks for the nested writes: a row created by this same call can
  // never match the filter. (Verified against the local database — Prisma ran
  // the delete AFTER the create, so a `notIn` filter silently wiped the row
  // that had just been added.) A payload with no matching id replaces the
  // whole set, which is the previous behaviour.
  // `keptIds` empty (no id matched this parent) removes the whole set, which
  // is the previous replace-all behaviour.
  const kept = new Set(keptIds);
  const removed = existingIds.filter((id) => !kept.has(id));
  if (removed.length) nested.deleteMany = { id: { in: removed } };
  return nested;
}

const CAMPAIGN_LIST_INCLUDE = {
  publisher: { select: { id: true, nameFa: true, slug: true } },
  product: { select: { id: true, titleFa: true, slug: true, coverUrl: true } },
  _count: { select: { tiers: true, orderItems: true } },
} satisfies Prisma.CampaignInclude;

const CAMPAIGN_DETAIL_INCLUDE = {
  publisher: { select: { id: true, nameFa: true, slug: true, logoUrl: true } },
  product: { select: { id: true, titleFa: true, slug: true, coverUrl: true } },
  tiers: { orderBy: { sortOrder: "asc" as const } },
  stretchGoals: { orderBy: { sortOrder: "asc" as const } },
  updates: { orderBy: { publishedAt: "desc" as const } },
  faqs: { orderBy: { sortOrder: "asc" as const } },
} satisfies Prisma.CampaignInclude;

/** True when the caller is a publisher role bound to a publisher account. */
function isPublisher(user: AuthUser): boolean {
  return Boolean(user.publisherId && user.roles.includes("publisher"));
}

function isPublisherOnly(actor: AuthUser): boolean {
  return (
    Boolean(actor.roles.includes("publisher")) &&
    !actor.roles.includes("admin") &&
    !actor.roles.includes("super_admin")
  );
}

/** Pick only whitelisted fields that are present in the body. */
function pick<T>(body: Record<string, unknown>, fields: readonly string[]): T {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (body[f] !== undefined) out[f] = body[f];
  }
  return out as T;
}

@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);

    const where: Prisma.CampaignWhereInput = {};
    if (params.search) {
      where.OR = [
        { titleFa: contains(params.search) },
        { titleEn: contains(params.search) },
      ];
    }
    if (typeof query.status === "string" && query.status) where.status = query.status;

    // Publisher isolation: a publisher-role caller only sees their own campaigns.
    if (isPublisher(user)) {
      where.publisherId = user.publisherId;
    } else if (typeof query.publisherId === "string" && query.publisherId) {
      where.publisherId = query.publisherId;
    }

    const [data, total] = await Promise.all([
      this.prisma.campaign.findMany({
        where,
        orderBy: params.orderBy as Prisma.CampaignOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: CAMPAIGN_LIST_INCLUDE,
      }),
      this.prisma.campaign.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async get(id: string, user: AuthUser) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id },
      include: CAMPAIGN_DETAIL_INCLUDE,
    });
    if (!campaign) throw new NotFoundException("کمپین یافت نشد.");

    // Publisher isolation: publishers may only read their own campaigns.
    if (isPublisher(user) && campaign.publisherId !== user.publisherId) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }
    return campaign;
  }

  async create(body: CreateCampaignBody, actor: AuthUser, ip?: string) {
    if (body.quotaReachedManually !== undefined && isPublisherOnly(actor)) {
      throw new ForbiddenException("تأیید دستی حد نصاب فقط توسط مدیر امکان‌پذیر است.");
    }
    if (isPublisher(actor)) {
      body.publisherId = actor.publisherId!;
    }

    // The linked product must exist and belong to the campaign's publisher.
    // Without this check a campaign could front another publisher's product —
    // its pre-order page would sell an item whose money belongs to someone else.
    const product = await this.prisma.product.findUnique({
      where: { id: body.productId },
      select: { id: true, publisherId: true, priceToman: true, cashbackPercent: true },
    });
    if (!product) {
      throw new BadRequestException("محصول انتخاب‌شده برای کمپین یافت نشد.");
    }
    if (product.publisherId !== body.publisherId) {
      throw new BadRequestException("محصول انتخاب‌شده به این ناشر تعلق ندارد.");
    }

    const data = pick<Prisma.CampaignCreateInput>(
      body as unknown as Record<string, unknown>,
      CAMPAIGN_UPDATE_FIELDS
    );
    data.publisher = { connect: { id: body.publisherId } };
    data.product = { connect: { id: body.productId } };
    if (!data.status || isPublisherOnly(actor)) {
      data.status = "draft";
    }
    // Price parity with the product. The order transaction prices a campaign
    // line (without a tier) from `products.price_toman`, so a campaign that
    // advertises its own "base price" shows the buyer a number nothing ever
    // charges. The product's price is the single source of truth; tiers stay
    // free to carry their own (higher) prices because the order honors them.
    data.basePriceToman = product.priceToman;
    // Cashback parity too: the pre-order page advertises the product's own
    // cashback rate, so the campaign can never promise a different one.
    data.cashbackPercent = product.cashbackPercent;

    if (body.tiers?.length) {
      data.tiers = { create: body.tiers.map((t) => pick<Prisma.CampaignTierCreateWithoutCampaignInput>(t as unknown as Record<string, unknown>, ["titleFa", "titleEn", "priceToman", "pledgeAmountToman", "originalPriceToman", "descriptionFa", "includesFa", "estimatedDelivery", "limitCount", "isFeatured", "sortOrder"])) };
    }
    if (body.stretchGoals?.length) {
      data.stretchGoals = { create: body.stretchGoals.map((s) => pick<Prisma.CampaignStretchGoalCreateWithoutCampaignInput>(s as unknown as Record<string, unknown>, ["amountToman", "titleFa", "descriptionFa", "sortOrder"])) };
    }
    if (body.updates?.length) {
      data.updates = { create: body.updates.map((u) => pick<Prisma.CampaignUpdateCreateWithoutCampaignInput>(u as unknown as Record<string, unknown>, ["titleFa", "contentFa", "imageUrls", "videoUrl", "productionStage", "isBackersOnly", "publishedAt"])) };
    }
    if (body.faqs?.length) {
      data.faqs = { create: body.faqs.map((f) => pick<Prisma.CampaignFaqCreateWithoutCampaignInput>(f as unknown as Record<string, unknown>, ["questionFa", "answerFa", "sortOrder"])) };
    }

    // `slug` is unique — a duplicate campaign slug is a 409, not a 500.
    const campaign = await withUniqueConflict("کمپین", () =>
      this.prisma.campaign.create({ data })
    );

    if (isPublisherOnly(actor) && actor.publisherId) {
      await this.prisma.approvalRequest.create({
        data: {
          publisherId: actor.publisherId,
          requesterId: actor.id,
          entityKind: "Campaign",
          entityId: campaign.id,
          proposedChanges: { status: "active" },
          status: "pending",
        },
      });
    }

    await this.audit.write({
      actor,
      ip,
      action: "CREATE_CAMPAIGN",
      entityKind: "Campaign",
      entityId: campaign.id,
      newValue: { titleFa: campaign.titleFa, slug: campaign.slug, status: campaign.status, quotaReachedManually: campaign.quotaReachedManually },
    });
    return campaign;
  }

  async update(id: string, body: UpdateCampaignBody, actor: AuthUser, ip?: string) {
    // The nested ids are needed to update children in place instead of
    // deleting and recreating them (which would reset backers/counters and
    // detach order items that reference a tier).
    const existing = await this.prisma.campaign.findUnique({
      where: { id },
      include: {
        tiers: { select: { id: true } },
        stretchGoals: { select: { id: true } },
        updates: { select: { id: true } },
        faqs: { select: { id: true } },
        product: { select: { priceToman: true, cashbackPercent: true } },
      },
    });
    if (!existing) throw new NotFoundException("کمپین یافت نشد.");

    // Publisher isolation: publishers may only edit their own campaigns.
    if (isPublisher(actor) && existing.publisherId !== actor.publisherId) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }

    const data = pick<Prisma.CampaignUpdateInput>(
      body as unknown as Record<string, unknown>,
      CAMPAIGN_UPDATE_FIELDS
    );
    if (body.quotaReachedManually !== undefined && isPublisherOnly(actor)) {
      throw new ForbiddenException("تأیید دستی حد نصاب فقط توسط مدیر امکان‌پذیر است.");
    }
    // Same price parity as create: the campaign's base price is always the
    // linked product's price, so the pre-order page and the order agree — and
    // the cashback mirror always follows the product's own rate.
    data.basePriceToman = existing.product.priceToman;
    data.cashbackPercent = existing.product.cashbackPercent;

    // Nested relations: each list is synced in place by id (see syncNested).
    const rows = (list: unknown) => list as ReadonlyArray<Record<string, unknown>>;
    if (body.tiers) {
      data.tiers = syncNested(
        rows(body.tiers),
        existing.tiers.map((t) => t.id),
        NESTED_FIELDS.tiers
      ) as unknown as Prisma.CampaignUpdateInput["tiers"];
    }
    if (body.stretchGoals) {
      data.stretchGoals = syncNested(
        rows(body.stretchGoals),
        existing.stretchGoals.map((s) => s.id),
        NESTED_FIELDS.stretchGoals
      ) as unknown as Prisma.CampaignUpdateInput["stretchGoals"];
    }
    if (body.updates) {
      data.updates = syncNested(
        rows(body.updates),
        existing.updates.map((u) => u.id),
        NESTED_FIELDS.updates
      ) as unknown as Prisma.CampaignUpdateInput["updates"];
    }
    if (body.faqs) {
      data.faqs = syncNested(
        rows(body.faqs),
        existing.faqs.map((f) => f.id),
        NESTED_FIELDS.faqs
      ) as unknown as Prisma.CampaignUpdateInput["faqs"];
    }

    if (isPublisherOnly(actor)) {
      data.status = "draft";
    }

    const campaign = await withUniqueConflict("کمپین", () =>
      this.prisma.campaign.update({ where: { id }, data })
    );

    if (isPublisherOnly(actor) && actor.publisherId) {
      const existingReq = await this.prisma.approvalRequest.findFirst({
        where: { entityKind: "Campaign", entityId: id, status: "pending" },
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
            entityKind: "Campaign",
            entityId: id,
            proposedChanges: { status: "active" },
            status: "pending",
          },
        });
      }
    } else if (!isPublisherOnly(actor) && data.status === "active") {
      await this.prisma.approvalRequest.updateMany({
        where: { entityKind: "Campaign", entityId: id, status: "pending" },
        data: {
          status: "approved",
          reviewerId: actor.id,
          reviewedAt: new Date(),
          reviewNote: "تأیید نهایی و فعال‌سازی توسط مدیر",
        },
      });
    }

    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_CAMPAIGN",
      entityKind: "Campaign",
      entityId: id,
      previousValue: { titleFa: existing.titleFa, status: existing.status, quotaReachedManually: existing.quotaReachedManually },
      newValue: { titleFa: campaign.titleFa, status: campaign.status, quotaReachedManually: campaign.quotaReachedManually },
    });
    return campaign;
  }

  /** Publish a draft/scheduled campaign — makes it live (active). Only admins can approve and publish. */
  async publish(id: string, actor: AuthUser, ip?: string) {
    if (isPublisherOnly(actor)) {
      throw new ForbiddenException("انتشار و تأیید نهایی کمپین فقط توسط مدیر امکان‌پذیر است.");
    }

    const existing = await this.prisma.campaign.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("کمپین یافت نشد.");

    // Publisher isolation: publishers may only publish their own campaigns.
    if (isPublisher(actor) && existing.publisherId !== actor.publisherId) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }

    if (existing.status !== "draft" && existing.status !== "scheduled") {
      throw new BadRequestException("فقط کمپین‌های پیش‌نویس یا زمان‌بندی‌شده قابل انتشار هستند.");
    }

    const campaign = await this.prisma.campaign.update({
      where: { id },
      data: { status: "active" },
    });

    await this.prisma.approvalRequest.updateMany({
      where: { entityKind: "Campaign", entityId: id, status: "pending" },
      data: {
        status: "approved",
        reviewerId: actor.id,
        reviewedAt: new Date(),
        reviewNote: "انتشار مستقیم توسط مدیر",
      },
    });

    await this.audit.write({
      actor,
      ip,
      action: "PUBLISH_CAMPAIGN",
      entityKind: "Campaign",
      entityId: id,
      previousValue: { status: existing.status },
      newValue: { status: campaign.status },
    });
    return campaign;
  }

  /** Cancel a campaign (soft delete — keeps history, removes it from rotation). */
  async remove(id: string, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.campaign.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("کمپین یافت نشد.");

    // Publisher isolation: publishers may only cancel their own campaigns.
    if (isPublisher(actor) && existing.publisherId !== actor.publisherId) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }

    const campaign = await this.prisma.campaign.update({
      where: { id },
      data: { status: "cancelled" },
    });
    await this.audit.write({
      actor,
      ip,
      action: "DELETE_CAMPAIGN",
      entityKind: "Campaign",
      entityId: id,
      previousValue: { status: existing.status },
      newValue: { status: campaign.status },
    });
    return campaign;
  }
}
