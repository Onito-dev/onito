import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  CreateApprovalBody,
  ReviewApprovalBody,
  UpdateCampaignBody,
  UpdateProductBody,
  UpdatePublisherBody,
} from "@onito/shared-types";
import {
  updateCampaignBodySchema,
  updateProductBodySchema,
  updatePublisherBodySchema,
} from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { ProductsService } from "../products/products.service";
import { CampaignsService } from "../campaigns/campaigns.service";
import { PublishersService } from "../publishers/publishers.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";

type EntityKind = "Product" | "Campaign" | "Publisher";

/**
 * Publisher change approvals (فاز تأییدها).
 *
 * The RBAC matrix marks `products.create/update/delete` and
 * `campaigns.create/update/publish` for a publisher as **submit**: a publisher
 * proposes a change, and an admin/sales/content reviewer approves or rejects it
 * here. A request that is never APPLIED would be theatre, so `approve` runs the
 * stored `proposedChanges` through the owning service (`ProductsService.update`
 * etc.) — the same whitelist and validation a direct edit would hit, with the
 * reviewer as the audit actor.
 */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly products: ProductsService,
    private readonly campaigns: CampaignsService,
    private readonly publishers: PublishersService
  ) {}

  /** Which publisher owns the target entity — the anchor of the isolation rule. */
  private async resolveTarget(entityKind: string, entityId: string): Promise<string> {
    if (entityKind === "Product") {
      const product = await this.prisma.product.findUnique({
        where: { id: entityId },
        select: { publisherId: true },
      });
      if (!product) throw new NotFoundException("محصول مورد نظر یافت نشد.");
      return product.publisherId;
    }
    if (entityKind === "Campaign") {
      const campaign = await this.prisma.campaign.findUnique({
        where: { id: entityId },
        select: { publisherId: true },
      });
      if (!campaign) throw new NotFoundException("کمپین مورد نظر یافت نشد.");
      return campaign.publisherId;
    }
    if (entityKind === "Publisher") {
      const publisher = await this.prisma.publisher.findUnique({
        where: { id: entityId },
        select: { id: true },
      });
      if (!publisher) throw new NotFoundException("ناشر مورد نظر یافت نشد.");
      return publisher.id;
    }
    throw new BadRequestException("نوع موجودیت پشتیبانی نمی‌شود.");
  }

  /** Validate the proposed body with the owning entity's own update shape. */
  private parseChanges(entityKind: string, proposedChanges: unknown) {
    const schema =
      entityKind === "Product"
        ? updateProductBodySchema
        : entityKind === "Campaign"
          ? updateCampaignBodySchema
          : entityKind === "Publisher"
            ? updatePublisherBodySchema
            : null;
    if (!schema) throw new BadRequestException("نوع موجودیت پشتیبانی نمی‌شود.");

    const parsed = schema.safeParse(proposedChanges);
    if (!parsed.success) {
      throw new BadRequestException({
        message: "تغییرات پیشنهادی نامعتبر است.",
        details: parsed.error.flatten(),
      });
    }
    const data = parsed.data as Record<string, unknown>;
    if (Object.keys(data).length === 0) {
      throw new BadRequestException("تغییرات پیشنهادی خالی است.");
    }
    return data;
  }

  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);
    const where: Prisma.ApprovalRequestWhereInput = {};

    // Publisher isolation: a publisher only ever sees its own requests.
    if (user.publisherId && user.roles.includes("publisher")) {
      where.publisherId = user.publisherId;
    } else if (typeof query.publisherId === "string" && query.publisherId) {
      where.publisherId = query.publisherId;
    }
    if (typeof query.status === "string" && query.status) where.status = query.status;
    if (typeof query.entityKind === "string" && query.entityKind) {
      where.entityKind = query.entityKind;
    }
    // AND (not a second `where.entityKind = …`) so an explicit entityKind
    // filter narrows instead of being overwritten by the search.
    if (params.search) where.AND = [{ entityKind: contains(params.search) }];

    const [data, total] = await Promise.all([
      this.prisma.approvalRequest.findMany({
        where,
        orderBy: params.orderBy as Prisma.ApprovalRequestOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: {
          requester: { select: { id: true, displayName: true, phone: true } },
          reviewer: { select: { id: true, displayName: true } },
          publisher: { select: { id: true, nameFa: true, slug: true } },
        },
      }),
      this.prisma.approvalRequest.count({ where }),
    ]);
    return buildPaginated(data, total, params);
  }

  async get(id: string, user: AuthUser) {
    const request = await this.prisma.approvalRequest.findUnique({
      where: { id },
      include: {
        requester: { select: { id: true, displayName: true, phone: true } },
        reviewer: { select: { id: true, displayName: true } },
        publisher: { select: { id: true, nameFa: true, slug: true } },
      },
    });
    if (!request) throw new NotFoundException("درخواست تأیید یافت نشد.");

    if (user.publisherId && user.roles.includes("publisher")) {
      if (request.publisherId !== user.publisherId) {
        throw new ForbiddenException("دسترسی غیرمجاز.");
      }
    }
    return request;
  }

  /** Publisher (or staff on their behalf): propose a change to an owned entity. */
  async create(body: CreateApprovalBody, user: AuthUser, ip?: string) {
    const publisherId = await this.resolveTarget(body.entityKind, body.entityId);

    if (user.publisherId && user.roles.includes("publisher")) {
      if (publisherId !== user.publisherId) {
        throw new ForbiddenException("دسترسی غیرمجاز.");
      }
    }

    // Fail at submission instead of at review: a proposal that could never pass
    // the entity's own update schema is a dead request either way.
    this.parseChanges(body.entityKind, body.proposedChanges);

    const existingPending = await this.prisma.approvalRequest.findFirst({
      where: {
        entityKind: body.entityKind,
        entityId: body.entityId,
        status: "pending",
      },
      select: { id: true },
    });
    if (existingPending) {
      throw new ConflictException("برای این مورد یک درخواست در انتظار تأیید وجود دارد.");
    }

    const request = await this.prisma.approvalRequest.create({
      data: {
        publisherId,
        requesterId: user.id,
        entityKind: body.entityKind,
        entityId: body.entityId,
        proposedChanges: body.proposedChanges as Prisma.InputJsonValue,
        status: "pending",
      },
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "CREATE_APPROVAL_REQUEST",
      entityKind: "ApprovalRequest",
      entityId: request.id,
      newValue: {
        entityKind: body.entityKind,
        entityId: body.entityId,
        proposedChanges: body.proposedChanges,
      },
    });

    return request;
  }

  /**
   * Reviewer: approve (and APPLY the changes) or reject. Only `pending`
   * requests can be decided, and the decision is recorded on the row.
   *
   * The change is applied BEFORE the row turns `approved`: if the owning service
   * refuses (deleted entity, stale price, tightened schema), the request stays
   * pending and the reviewer sees the real error instead of a green badge over
   * an unapplied edit.
   */
  async review(id: string, body: ReviewApprovalBody, user: AuthUser, ip?: string) {
    const request = await this.prisma.approvalRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException("درخواست تأیید یافت نشد.");
    if (request.status !== "pending") {
      throw new ConflictException("این درخواست قبلاً بررسی شده است.");
    }

    if (body.status === "approved") {
      const changes = this.parseChanges(request.entityKind, request.proposedChanges);
      if (request.entityKind === "Product") {
        await this.products.update(
          request.entityId,
          changes as UpdateProductBody,
          user,
          ip
        );
      } else if (request.entityKind === "Campaign") {
        await this.campaigns.update(
          request.entityId,
          changes as UpdateCampaignBody,
          user,
          ip
        );
      } else {
        await this.publishers.update(
          request.entityId,
          changes as UpdatePublisherBody,
          user,
          ip
        );
      }
    }

    const updated = await this.prisma.approvalRequest.update({
      where: { id },
      data: {
        status: body.status,
        reviewerId: user.id,
        reviewNote: body.reviewNote,
        reviewedAt: new Date(),
      },
      include: {
        requester: { select: { id: true, displayName: true } },
        reviewer: { select: { id: true, displayName: true } },
      },
    });

    await this.audit.write({
      actor: user,
      ip,
      action: body.status === "approved" ? "APPROVE_APPROVAL_REQUEST" : "REJECT_APPROVAL_REQUEST",
      entityKind: "ApprovalRequest",
      entityId: id,
      previousValue: { status: request.status },
      newValue: {
        status: updated.status,
        reviewNote: body.reviewNote ?? null,
        entityKind: request.entityKind,
        entityId: request.entityId,
        applied: body.status === "approved",
      },
    });

    await this.notifyRequester(
      request.requesterId,
      request.id,
      request.entityKind,
      updated.status,
      body.reviewNote
    );
    return updated;
  }

  /** Requester: pull back an undecided request. */
  async withdraw(id: string, user: AuthUser, ip?: string) {
    const request = await this.prisma.approvalRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException("درخواست تأیید یافت نشد.");
    if (request.requesterId !== user.id) {
      throw new ForbiddenException("فقط ثبت‌کنندهٔ درخواست می‌تواند آن را لغو کند.");
    }
    if (request.status !== "pending") {
      throw new ConflictException("این درخواست قبلاً بررسی شده است.");
    }

    const updated = await this.prisma.approvalRequest.update({
      where: { id },
      data: { status: "withdrawn", reviewedAt: new Date() },
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "WITHDRAW_APPROVAL_REQUEST",
      entityKind: "ApprovalRequest",
      entityId: id,
      previousValue: { status: request.status },
      newValue: { status: updated.status },
    });

    return updated;
  }

  private async notifyRequester(
    requesterId: string,
    requestId: string,
    entityKind: string,
    status: string,
    note?: string
  ) {
    const label =
      entityKind === "Product" ? "محصول" : entityKind === "Campaign" ? "کمپین" : "ناشر";
    await this.prisma.notification.create({
      data: {
        userId: requesterId,
        type: status === "approved" ? "approval_approved" : "approval_rejected",
        titleFa: status === "approved" ? "درخواست تغییر تأیید شد" : "درخواست تغییر رد شد",
        bodyFa:
          status === "approved"
            ? `تغییر پیشنهادی شما روی ${label} اعمال شد.${note ? ` یادداشت: ${note}` : ""}`
            : `تغییر پیشنهادی شما روی ${label} تأیید نشد.${note ? ` دلیل: ${note}` : ""}`,
        entityKind: "ApprovalRequest",
        entityId: requestId,
      },
    });
  }
}
