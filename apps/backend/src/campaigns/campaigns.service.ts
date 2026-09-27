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
  "targetQuotaCount", "startDate", "endDate", "estimatedDelivery", "status",
  "installmentSupported", "minAdvanceDepositPercent", "risksFa",
] as const;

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
    // Publishers may only create campaigns for their own publisher account.
    if (isPublisher(actor) && body.publisherId !== actor.publisherId) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }

    const data = pick<Prisma.CampaignCreateInput>(
      body as unknown as Record<string, unknown>,
      CAMPAIGN_UPDATE_FIELDS
    );
    data.publisher = { connect: { id: body.publisherId } };
    data.product = { connect: { id: body.productId } };
    if (!data.status) data.status = "draft";

    if (body.tiers?.length) {
      data.tiers = { create: body.tiers.map((t) => pick<Prisma.CampaignTierCreateWithoutCampaignInput>(t as unknown as Record<string, unknown>, ["titleFa", "titleEn", "priceToman", "pledgeAmountToman", "originalPriceToman", "descriptionFa", "includesFa", "estimatedDelivery", "limitCount", "isFeatured", "sortOrder"])) };
    }
    if (body.stretchGoals?.length) {
      data.stretchGoals = { create: body.stretchGoals.map((s) => pick<Prisma.CampaignStretchGoalCreateWithoutCampaignInput>(s as unknown as Record<string, unknown>, ["amountToman", "titleFa", "descriptionFa", "sortOrder"])) };
    }
    if (body.updates?.length) {
      data.updates = { create: body.updates.map((u) => pick<Prisma.CampaignUpdateCreateWithoutCampaignInput>(u as unknown as Record<string, unknown>, ["titleFa", "contentFa", "isBackersOnly", "publishedAt"])) };
    }
    if (body.faqs?.length) {
      data.faqs = { create: body.faqs.map((f) => pick<Prisma.CampaignFaqCreateWithoutCampaignInput>(f as unknown as Record<string, unknown>, ["questionFa", "answerFa", "sortOrder"])) };
    }

    // `slug` is unique — a duplicate campaign slug is a 409, not a 500.
    const campaign = await withUniqueConflict("کمپین", () =>
      this.prisma.campaign.create({ data })
    );
    await this.audit.write({
      actor,
      ip,
      action: "CREATE_CAMPAIGN",
      entityKind: "Campaign",
      entityId: campaign.id,
      newValue: { titleFa: campaign.titleFa, slug: campaign.slug, status: campaign.status },
    });
    return campaign;
  }

  async update(id: string, body: UpdateCampaignBody, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.campaign.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("کمپین یافت نشد.");

    // Publisher isolation: publishers may only edit their own campaigns.
    if (isPublisher(actor) && existing.publisherId !== actor.publisherId) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }

    const data = pick<Prisma.CampaignUpdateInput>(
      body as unknown as Record<string, unknown>,
      CAMPAIGN_UPDATE_FIELDS
    );

    // Nested relations are replaced wholesale when provided (id-aware for
    // partial edits is intentionally out of scope here — send the full set).
    if (body.tiers) {
      data.tiers = {
        deleteMany: {},
        create: body.tiers.map((t) => pick<Prisma.CampaignTierCreateWithoutCampaignInput>(t as unknown as Record<string, unknown>, ["titleFa", "titleEn", "priceToman", "pledgeAmountToman", "originalPriceToman", "descriptionFa", "includesFa", "estimatedDelivery", "limitCount", "isFeatured", "sortOrder"])),
      };
    }
    if (body.stretchGoals) {
      data.stretchGoals = {
        deleteMany: {},
        create: body.stretchGoals.map((s) => pick<Prisma.CampaignStretchGoalCreateWithoutCampaignInput>(s as unknown as Record<string, unknown>, ["amountToman", "titleFa", "descriptionFa", "sortOrder"])),
      };
    }
    if (body.updates) {
      data.updates = {
        deleteMany: {},
        create: body.updates.map((u) => pick<Prisma.CampaignUpdateCreateWithoutCampaignInput>(u as unknown as Record<string, unknown>, ["titleFa", "contentFa", "isBackersOnly", "publishedAt"])),
      };
    }
    if (body.faqs) {
      data.faqs = {
        deleteMany: {},
        create: body.faqs.map((f) => pick<Prisma.CampaignFaqCreateWithoutCampaignInput>(f as unknown as Record<string, unknown>, ["questionFa", "answerFa", "sortOrder"])),
      };
    }

    const campaign = await withUniqueConflict("کمپین", () =>
      this.prisma.campaign.update({ where: { id }, data })
    );
    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_CAMPAIGN",
      entityKind: "Campaign",
      entityId: id,
      previousValue: { titleFa: existing.titleFa, status: existing.status },
      newValue: { titleFa: campaign.titleFa, status: campaign.status },
    });
    return campaign;
  }

  /** Publish a draft/scheduled campaign — makes it live (active). */
  async publish(id: string, actor: AuthUser, ip?: string) {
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
