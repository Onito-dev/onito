import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  CreateReviewBody,
  CreateReviewCommentBody,
  ModerateReviewBody,
  ReviewAuthor,
  ReviewComment,
  ReviewCommentStatus,
  ReviewPolicy,
  UpdateReviewBody,
} from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";

/** Content setting that holds the review policy (see `GET /v1/content/settings`). */
export const REVIEW_SETTING_KEY = "reviews";

/**
 * Defaults are deliberately the FRIENDLY ones: a review appears immediately and
 * anyone signed in may write one. A store that silently swallows every review
 * into a moderation queue looks broken to the customer who just wrote it, so
 * holding reviews back is an explicit, admin-chosen setting.
 */
export const DEFAULT_REVIEW_POLICY: ReviewPolicy = {
  autoApprove: true,
  requireVerifiedPurchase: false,
  maxReplyDepth: 3,
};

const MODERATE_PERMISSION = "reviews.moderate";

/** Coerce whatever is stored in the `reviews` setting into a usable policy. */
export function normalizeReviewPolicy(raw: unknown): ReviewPolicy {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const depth = Number(source.maxReplyDepth);
  return {
    autoApprove:
      typeof source.autoApprove === "boolean"
        ? source.autoApprove
        : DEFAULT_REVIEW_POLICY.autoApprove,
    requireVerifiedPurchase:
      typeof source.requireVerifiedPurchase === "boolean"
        ? source.requireVerifiedPurchase
        : DEFAULT_REVIEW_POLICY.requireVerifiedPurchase,
    maxReplyDepth:
      Number.isInteger(depth) && depth >= 1 && depth <= 5
        ? depth
        : DEFAULT_REVIEW_POLICY.maxReplyDepth,
  };
}

/** Json columns hold `string[]`; anything else is treated as empty. */
function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** Overwrite a `pros`/`cons` column, dropping duplicates and blanks. */
function cleanList(list: string[] | undefined): string[] {
  if (!list?.length) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const item = raw.trim();
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * A public name for a reviewer. Reviews are world-readable, so a raw phone
 * number must never be exposed — an unnamed user shows as a masked phone
 * (`۰۹۱۲***۱۱۱۱`), which is recognizable to its owner and useless to anyone else.
 */
function displayNameOf(user: { displayName: string | null; phone: string | null; username: string | null }): string {
  const name = (user.displayName ?? "").trim() || (user.username ?? "").trim();
  if (name) return name;
  const phone = (user.phone ?? "").trim();
  if (phone.length >= 7) {
    const fa = (s: string) => s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
    return fa(`${phone.slice(0, 4)}***${phone.slice(-4)}`);
  }
  return "کاربر اونیتو";
}

const REVIEW_INCLUDE = {
  user: { select: { id: true, displayName: true, username: true, phone: true } },
  // The moderation queue and the profile list both span products, so the title
  // and slug travel with the row (an admin cannot moderate "review #8f3…").
  product: { select: { titleFa: true, slug: true } },
} satisfies Prisma.ProductReviewInclude;

const COMMENT_INCLUDE = {
  user: { select: { id: true, displayName: true, username: true, phone: true } },
} satisfies Prisma.ReviewCommentInclude;

type ReviewWithUser = Prisma.ProductReviewGetPayload<{ include: typeof REVIEW_INCLUDE }>;
type CommentWithUser = Prisma.ReviewCommentGetPayload<{ include: typeof COMMENT_INCLUDE }>;

/** Everything needed to decide what the CALLER may see and do. */
interface Viewer {
  id?: string;
  canModerate: boolean;
  votedReviewIds: Set<string>;
  staffUserIds: Set<string>;
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService
  ) {}

  // ── Policy ────────────────────────────────────────────────────────────

  async policy(): Promise<ReviewPolicy> {
    const row = await this.prisma.setting.findUnique({
      where: { key: REVIEW_SETTING_KEY },
    });
    return normalizeReviewPolicy(row?.value);
  }

  // ── Reads ─────────────────────────────────────────────────────────────

  /**
   * The headline numbers for a product: average, total, verified count and the
   * 5→1 star breakdown, plus the caller's own review so the form can pre-fill.
   * Only APPROVED reviews are counted — a held review must not move the score.
   */
  async summary(productId: string, user?: AuthUser) {
    await this.assertProduct(productId);

    const rows = await this.prisma.productReview.findMany({
      where: { productId, status: "approved" },
      select: { rating: true, isVerifiedPurchase: true },
    });

    const breakdown = [0, 0, 0, 0, 0];
    let sum = 0;
    let verified = 0;
    for (const row of rows) {
      sum += row.rating;
      breakdown[Math.min(Math.max(row.rating, 1), 5) - 1] += 1;
      if (row.isVerifiedPurchase) verified += 1;
    }

    const mine = user
      ? await this.prisma.productReview.findUnique({
          where: { productId_userId: { productId, userId: user.id } },
          include: REVIEW_INCLUDE,
        })
      : null;

    return {
      productId,
      averageRating: rows.length ? Math.round((sum / rows.length) * 10) / 10 : 0,
      reviewsCount: rows.length,
      verifiedCount: verified,
      breakdown,
      ...(mine ? { myReview: await this.decorate(mine, await this.viewer(user)) } : {}),
    };
  }

  /**
   * The review list for one product. Anonymous callers and customers only ever
   * see APPROVED reviews; a moderator may pass `status` to inspect the queue.
   */
  async list(query: Record<string, unknown>, user?: AuthUser) {
    const params = parsePagination(query);
    const viewer = await this.viewer(user);
    const moderator = viewer.canModerate;

    const where: Prisma.ProductReviewWhereInput = {};
    if (typeof query.productId === "string" && query.productId) {
      where.productId = query.productId;
    }
    if (typeof query.rating === "string" && query.rating) {
      const rating = Number(query.rating);
      if (Number.isInteger(rating) && rating >= 1 && rating <= 5) where.rating = rating;
    }
    if (typeof query.verifiedOnly === "string" && query.verifiedOnly === "true") {
      where.isVerifiedPurchase = true;
    }

    const requested = typeof query.status === "string" ? query.status : "";
    if (moderator && requested) {
      where.status = requested;
    } else if (moderator && query.all !== "true") {
      where.status = "approved";
    } else if (!moderator) {
      where.status = "approved";
    }

    if (params.search) {
      const search = contains(params.search);
      where.OR = [
        { body: search },
        { titleFa: search },
        { user: { displayName: search } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.productReview.findMany({
        where,
        include: REVIEW_INCLUDE,
        orderBy: [{ helpfulCount: "desc" }, { createdAt: "desc" }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.productReview.count({ where }),
    ]);

    // Resolve the staff badge for the REVIEW authors only. Adding every author
    // to `staffUserIds` is what once badged ordinary customers as «تیم اونیتو».
    await this.markStaff(
      viewer,
      rows.map((r) => r.userId)
    );
    const comments = await this.commentsFor(
      rows.filter((r) => r.status === "approved").map((r) => r.id),
      viewer
    );

    const data = rows.map((row) => this.toReview(row, viewer, comments.get(row.id) ?? []));
    return buildPaginated(data, total, params);
  }

  /**
   * The caller's OWN reviews, newest first — the profile page needs to show a
   * customer the reviews they wrote and, importantly, whether one is still
   * waiting for moderation (otherwise a held review just looks lost).
   */
  async mine(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);
    const viewer = await this.viewer(user);
    const where: Prisma.ProductReviewWhereInput = { userId: user.id };

    const [rows, total] = await Promise.all([
      this.prisma.productReview.findMany({
        where,
        include: REVIEW_INCLUDE,
        orderBy: { createdAt: "desc" },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.productReview.count({ where }),
    ]);

    const comments = await this.commentsFor(
      rows.map((r) => r.id),
      viewer
    );

    return buildPaginated(
      rows.map((row) => this.toReview(row, viewer, comments.get(row.id) ?? [])),
      total,
      params
    );
  }

  /** One review, with its thread. Visible unless it is held and you moderate it. */
  async get(id: string, user?: AuthUser) {
    const row = await this.prisma.productReview.findUnique({
      where: { id },
      include: REVIEW_INCLUDE,
    });
    if (!row) throw new NotFoundException("نظر یافت نشد.");

    const viewer = await this.viewer(user);
    const mine = row.userId === viewer.id;
    if (row.status !== "approved" && !mine && !viewer.canModerate) {
      throw new NotFoundException("نظر یافت نشد.");
    }

    const comments = await this.commentsFor([row.id], viewer);
    return this.toReview(row, viewer, comments.get(row.id) ?? []);
  }

  // ── Writes ────────────────────────────────────────────────────────────

  /**
   * Create the caller's review for a product.
   *
   * Two rules matter and both are enforced here, never in the client:
   *  - **one review per customer per product** (the DB unique is the backstop);
   *  - the product's OWN publisher cannot review it — a self-review is the
   *    cheapest way to fake a rating.
   */
  async create(body: CreateReviewBody, user: AuthUser, ip?: string) {
    const product = await this.assertProduct(body.productId);
    await this.assertNotOwnProduct(product.publisherId, user);

    const policy = await this.policy();
    const existing = await this.prisma.productReview.findUnique({
      where: { productId_userId: { productId: body.productId, userId: user.id } },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException("شما قبلاً برای این محصول نظر ثبت کرده‌اید؛ می‌توانید آن را ویرایش کنید.");
    }

    const verified = await this.isVerifiedPurchase(body.productId, user.id);
    if (policy.requireVerifiedPurchase && !verified) {
      throw new ForbiddenException(
        "برای ثبت نظر باید این محصول را خریده و پرداخت آن تأیید شده باشد."
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.productReview.create({
        data: {
          productId: body.productId,
          userId: user.id,
          rating: body.rating,
          titleFa: body.titleFa?.trim() || null,
          body: body.body.trim(),
          pros: cleanList(body.pros) as Prisma.InputJsonValue,
          cons: cleanList(body.cons) as Prisma.InputJsonValue,
          status: policy.autoApprove ? "approved" : "pending",
          isVerifiedPurchase: verified,
        },
        include: REVIEW_INCLUDE,
      });
      await this.recomputeProductRating(tx, body.productId);
      return row;
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "CREATE_PRODUCT_REVIEW",
      entityKind: "ProductReview",
      entityId: created.id,
      newValue: { productId: created.productId, rating: created.rating, status: created.status },
    });

    return this.decorate(created, await this.viewer(user));
  }

  /** The author may edit their own review; an edit re-opens moderation when off. */
  async update(id: string, body: UpdateReviewBody, user: AuthUser, ip?: string) {
    const existing = await this.prisma.productReview.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("نظر یافت نشد.");
    if (existing.userId !== user.id) {
      throw new ForbiddenException("فقط نویسنده می‌تواند نظر خود را ویرایش کند.");
    }

    const policy = await this.policy();
    const rating = body.rating ?? existing.rating;
    const verified = existing.isVerifiedPurchase
      ? true
      : await this.isVerifiedPurchase(existing.productId, user.id);

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.productReview.update({
        where: { id },
        data: {
          ...(body.rating !== undefined ? { rating } : {}),
          ...(body.titleFa !== undefined ? { titleFa: body.titleFa.trim() || null } : {}),
          ...(body.body !== undefined ? { body: body.body.trim() } : {}),
          ...(body.pros !== undefined
            ? { pros: cleanList(body.pros) as Prisma.InputJsonValue }
            : {}),
          ...(body.cons !== undefined
            ? { cons: cleanList(body.cons) as Prisma.InputJsonValue }
            : {}),
          ...(body.rating !== undefined || body.body !== undefined ? { isVerifiedPurchase: verified } : {}),
          // An edit is new content: with auto-approval off it must be re-checked.
          ...(policy.autoApprove ? {} : { status: "pending", rejectionReason: null }),
        },
        include: REVIEW_INCLUDE,
      });
      await this.recomputeProductRating(tx, existing.productId);
      return row;
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "UPDATE_PRODUCT_REVIEW",
      entityKind: "ProductReview",
      entityId: id,
      previousValue: { rating: existing.rating, status: existing.status },
      newValue: { rating: updated.rating, status: updated.status },
    });

    return this.decorate(updated, await this.viewer(user));
  }

  /** Author deletes their own review; a moderator may delete any. */
  async remove(id: string, user: AuthUser, ip?: string) {
    const existing = await this.prisma.productReview.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("نظر یافت نشد.");

    const moderator = user.permissions.includes(MODERATE_PERMISSION);
    if (existing.userId !== user.id && !moderator) {
      throw new ForbiddenException("اجازهٔ حذف این نظر را ندارید.");
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.productReview.delete({ where: { id } });
      await this.recomputeProductRating(tx, existing.productId);
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "DELETE_PRODUCT_REVIEW",
      entityKind: "ProductReview",
      entityId: id,
      previousValue: { productId: existing.productId, rating: existing.rating },
    });

    return { id };
  }

  /** Approve or reject a review. Only approved reviews affect the product rating. */
  async moderate(id: string, body: ModerateReviewBody, user: AuthUser, ip?: string) {
    const existing = await this.prisma.productReview.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("نظر یافت نشد.");

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.productReview.update({
        where: { id },
        data: {
          status: body.status,
          rejectionReason: body.status === "rejected" ? (body.reason?.trim() || null) : null,
          moderatedById: user.id,
          moderatedAt: new Date(),
        },
        include: REVIEW_INCLUDE,
      });
      await this.recomputeProductRating(tx, existing.productId);
      return row;
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "MODERATE_PRODUCT_REVIEW",
      entityKind: "ProductReview",
      entityId: id,
      previousValue: { status: existing.status },
      newValue: { status: updated.status, reason: body.reason },
    });

    const product = await this.prisma.product.findUnique({
      where: { id: existing.productId },
      select: { titleFa: true },
    });
    await this.notifications.notifyUser(existing.userId, {
      type: "review_moderated",
      titleFa:
        body.status === "approved" ? "نظر شما تأیید شد" : "نظر شما تأیید نشد",
      bodyFa: `${product?.titleFa ?? "محصول"}${
        body.status === "rejected" && body.reason ? ` — ${body.reason}` : ""
      }`,
      entityKind: "ProductReview",
      entityId: id,
    });

    return this.decorate(updated, await this.viewer(user));
  }

  /** Toggle the caller's "was this helpful?" vote and keep the counter in sync. */
  async toggleHelpful(id: string, user: AuthUser) {
    const review = await this.prisma.productReview.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!review || review.status !== "approved") throw new NotFoundException("نظر یافت نشد.");

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.reviewHelpfulVote.findUnique({
        where: { reviewId_userId: { reviewId: id, userId: user.id } },
        select: { id: true },
      });

      if (existing) {
        await tx.reviewHelpfulVote.delete({ where: { id: existing.id } });
      } else {
        await tx.reviewHelpfulVote.create({ data: { reviewId: id, userId: user.id } });
      }

      // Count rows rather than incrementing, so the stored number can never
      // drift from the votes that actually exist.
      const helpfulCount = await tx.reviewHelpfulVote.count({ where: { reviewId: id } });
      await tx.productReview.update({ where: { id }, data: { helpfulCount } });

      return { reviewId: id, hasVotedHelpful: !existing, helpfulCount };
    });
  }

  // ── Threaded replies ──────────────────────────────────────────────────

  /**
   * Reply to a review, or to another reply (`parentId`). The backend enforces
   * the reply depth from the policy, so the client cannot nest without limit.
   * The review's author is notified — unless they are the one replying.
   */
  async addComment(
    reviewId: string,
    body: CreateReviewCommentBody,
    user: AuthUser,
    ip?: string
  ) {
    const review = await this.prisma.productReview.findUnique({
      where: { id: reviewId },
      select: { id: true, userId: true, status: true, productId: true },
    });
    if (!review || review.status !== "approved") throw new NotFoundException("نظر یافت نشد.");

    const policy = await this.policy();
    let parentId: string | null = null;

    if (body.parentId) {
      const parent = await this.prisma.reviewComment.findUnique({
        where: { id: body.parentId },
        select: { id: true, reviewId: true, parentId: true },
      });
      if (!parent || parent.reviewId !== reviewId) {
        throw new BadRequestException("پاسخی که می‌خواهید به آن پاسخ دهید یافت نشد.");
      }
      // Depth 1 is a reply to the review; each extra level adds one.
      let depth = 1;
      let cursor = parent.parentId;
      while (cursor) {
        depth += 1;
        if (depth > 10) break;
        const next = await this.prisma.reviewComment.findUnique({
          where: { id: cursor },
          select: { parentId: true },
        });
        cursor = next?.parentId ?? null;
      }
      if (depth + 1 > policy.maxReplyDepth) {
        throw new BadRequestException(
          `در این بحث حداکثر ${policy.maxReplyDepth} سطح پاسخ مجاز است.`
        );
      }
      parentId = parent.id;
    }

    const created = await this.prisma.reviewComment.create({
      data: { reviewId, parentId, userId: user.id, body: body.body.trim() },
      include: COMMENT_INCLUDE,
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "CREATE_REVIEW_COMMENT",
      entityKind: "ReviewComment",
      entityId: created.id,
      newValue: { reviewId, parentId },
    });

    if (parentId) {
      const parent = await this.prisma.reviewComment.findUnique({
        where: { id: parentId },
        select: { userId: true },
      });
      if (parent && parent.userId !== user.id) {
        await this.notifyReply(parent.userId, review.productId, "به پاسخ شما در بحث محصول پاسخ داده شد.");
      }
    }
    if (review.userId !== user.id) {
      await this.notifyReply(review.userId, review.productId, "به نظر شما پاسخ داده شد.");
    }

    const viewer = await this.viewer(user);
    await this.markStaff(viewer, [created.userId]);
    return this.toComment(created, viewer, [], viewer.staffUserIds);
  }

  /** Remove a reply — its author, or a moderator. */
  async removeComment(id: string, user: AuthUser, ip?: string) {
    const existing = await this.prisma.reviewComment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("پاسخ یافت نشد.");

    const moderator = user.permissions.includes(MODERATE_PERMISSION);
    if (existing.userId !== user.id && !moderator) {
      throw new ForbiddenException("اجازهٔ حذف این پاسخ را ندارید.");
    }

    await this.prisma.reviewComment.delete({ where: { id } });
    await this.audit.write({
      actor: user,
      ip,
      action: "DELETE_REVIEW_COMMENT",
      entityKind: "ReviewComment",
      entityId: id,
    });
    return { id };
  }

  /** Hide/show a reply without destroying the thread (moderators only). */
  async setCommentStatus(id: string, status: ReviewCommentStatus, user: AuthUser, ip?: string) {
    const existing = await this.prisma.reviewComment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("پاسخ یافت نشد.");

    const updated = await this.prisma.reviewComment.update({
      where: { id },
      data: { status },
      include: COMMENT_INCLUDE,
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "MODERATE_REVIEW_COMMENT",
      entityKind: "ReviewComment",
      entityId: id,
      previousValue: { status: existing.status },
      newValue: { status },
    });

    const viewer = await this.viewer(user);
    await this.markStaff(viewer, [updated.userId]);
    return this.toComment(updated, viewer, [], viewer.staffUserIds);
  }

  // ── Internals ─────────────────────────────────────────────────────────

  private async assertProduct(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, status: true, titleFa: true, publisherId: true },
    });
    if (!product || product.status === "archived") {
      throw new NotFoundException("محصول یافت نشد.");
    }
    return product;
  }

  /** A publisher's own team must not review its own game. */
  private async assertNotOwnProduct(publisherId: string, user: AuthUser) {
    const membership = await this.prisma.publisherMember.findFirst({
      where: { publisherId, userId: user.id },
      select: { userId: true },
    });
    if (membership || user.publisherId === publisherId) {
      throw new ForbiddenException("نمی‌توانید برای محصول خودتان نظر ثبت کنید.");
    }
  }

  /**
   * Has the caller actually received this product? A paid order containing the
   * product is the evidence — a claim in the request body is not.
   */
  private async isVerifiedPurchase(productId: string, userId: string): Promise<boolean> {
    const customer = await this.prisma.customer.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!customer) return false;

    const item = await this.prisma.orderItem.findFirst({
      where: {
        productId,
        order: { customerId: customer.id, paymentStatus: "paid" },
      },
      select: { id: true },
    });
    return Boolean(item);
  }

  /** Who is asking: their id, whether they moderate, and what they have voted on. */
  private async viewer(user?: AuthUser): Promise<Viewer> {
    if (!user) return { canModerate: false, votedReviewIds: new Set(), staffUserIds: new Set() };
    const canModerate = user.permissions.includes(MODERATE_PERMISSION);
    const votes = await this.prisma.reviewHelpfulVote.findMany({
      where: { userId: user.id },
      select: { reviewId: true },
    });
    return {
      id: user.id,
      canModerate,
      votedReviewIds: new Set(votes.map((v) => v.reviewId)),
      staffUserIds: new Set(),
    };
  }

  private async notifyReply(userId: string, productId: string, bodyFa: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { titleFa: true },
    });
    await this.notifications.notifyUser(userId, {
      type: "review_reply",
      titleFa: "پاسخ جدید در بحث نظرها",
      bodyFa: `${product?.titleFa ?? "محصول"} — ${bodyFa}`,
      entityKind: "Product",
      entityId: productId,
    });
  }

  /**
   * The public rating of a product, recomputed from its APPROVED reviews.
   * Always counting from scratch (instead of incrementing) is what keeps the
   * number honest after an edit, a rejection or a delete.
   */
  private async recomputeProductRating(tx: Prisma.TransactionClient, productId: string) {
    const rows = await tx.productReview.findMany({
      where: { productId, status: "approved" },
      select: { rating: true },
    });
    const count = rows.length;
    const average = count
      ? Math.round((rows.reduce((sum, r) => sum + r.rating, 0) / count) * 100) / 100
      : 0;

    await tx.product.update({
      where: { id: productId },
      data: { rating: average, reviewsCount: count },
    });
  }

  /**
   * Load every review's thread in ONE query and nest it in memory.
   *
   * HIDDEN REPLIES TAKE THEIR SUBTREE WITH THEM: the tree is always built from
   * every row, and for anyone who cannot moderate the hidden nodes are dropped
   * afterwards — which removes their children too. The alternative (filtering
   * hidden rows out of the query) would orphan a visible reply whose parent was
   * hidden and silently promote it to the top of the thread, where it reads as
   * an answer to the review itself.
   */
  private async commentsFor(
    reviewIds: string[],
    viewer: Viewer
  ): Promise<Map<string, ReviewComment[]>> {
    const byReview = new Map<string, ReviewComment[]>();
    if (!reviewIds.length) return byReview;

    const rows = await this.prisma.reviewComment.findMany({
      where: { reviewId: { in: reviewIds } },
      include: COMMENT_INCLUDE,
      orderBy: { createdAt: "asc" },
    });
    // Same rule as the review authors: the CANDIDATE ids are resolved against
    // the actual permission, so only real moderators end up badged.
    await this.markStaff(
      viewer,
      rows.map((r) => r.userId)
    );

    const nodes = new Map<string, ReviewComment>();
    for (const row of rows) {
      nodes.set(row.id, this.toComment(row, viewer, [], viewer.staffUserIds));
    }
    // Second pass: attach children to their parent (or to the review root).
    for (const row of rows) {
      const node = nodes.get(row.id);
      if (!node) continue;
      const parent = row.parentId ? nodes.get(row.parentId) : undefined;
      if (parent) {
        parent.replies.push(node);
      } else {
        const list = byReview.get(row.reviewId) ?? [];
        list.push(node);
        byReview.set(row.reviewId, list);
      }
    }

    if (!viewer.canModerate) {
      for (const [reviewId, list] of byReview) {
        byReview.set(reviewId, pruneHidden(list));
      }
    }
    return byReview;
  }

  /**
   * Mark the given user ids as staff IF they really hold `reviews.moderate`.
   * `staffUserIds` must only ever contain actual moderators — everyone else is
   * an ordinary customer whose review must not wear the team badge.
   */
  private async markStaff(viewer: Viewer, userIds: string[]): Promise<void> {
    const candidates = userIds.filter((id) => id && !viewer.staffUserIds.has(id));
    if (!candidates.length) return;
    for (const id of await this.resolveStaff(candidates)) viewer.staffUserIds.add(id);
  }

  /** Which of these user ids hold the moderation permission (for reply badges). */
  private async resolveStaff(userIds: string[]): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    const rows = await this.prisma.userRole.findMany({
      where: {
        userId: { in: userIds },
        role: { permissions: { some: { permission: { slug: MODERATE_PERMISSION } } } },
      },
      select: { userId: true },
    });
    return new Set(rows.map((r) => r.userId));
  }

  private toAuthor(
    user: { id: string; displayName: string | null; username: string | null; phone: string | null },
    staffIds?: Set<string>
  ): ReviewAuthor {
    return {
      id: user.id,
      name: displayNameOf(user),
      isStaff: Boolean(staffIds?.has(user.id)),
    };
  }

  private toComment(
    row: CommentWithUser,
    viewer: Viewer,
    replies: ReviewComment[],
    staffIds?: Set<string>
  ): ReviewComment {
    return {
      id: row.id,
      reviewId: row.reviewId,
      ...(row.parentId ? { parentId: row.parentId } : {}),
      body: row.body,
      status: row.status as ReviewCommentStatus,
      isMine: row.userId === viewer.id,
      author: this.toAuthor(row.user, staffIds ?? viewer.staffUserIds),
      createdAt: row.createdAt.toISOString(),
      replies,
    };
  }

  /** One review → the public shape. `comments` is threaded and already filtered. */
  private toReview(row: ReviewWithUser, viewer: Viewer, comments: ReviewComment[]): unknown {
    return {
      id: row.id,
      productId: row.productId,
      productTitleFa: row.product.titleFa,
      productSlug: row.product.slug,
      rating: row.rating,
      ...(row.titleFa ? { titleFa: row.titleFa } : {}),
      body: row.body,
      pros: toStringArray(row.pros),
      cons: toStringArray(row.cons),
      status: row.status,
      ...(row.rejectionReason ? { rejectionReason: row.rejectionReason } : {}),
      isVerifiedPurchase: row.isVerifiedPurchase,
      helpfulCount: row.helpfulCount,
      hasVotedHelpful: viewer.votedReviewIds.has(row.id),
      isMine: row.userId === viewer.id,
      canModerate: viewer.canModerate,
      author: this.toAuthor(row.user, viewer.staffUserIds),
      comments,
      commentsCount: countComments(comments),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** The caller's own review, shaped for the summary endpoint. */
  private async decorate(row: ReviewWithUser, viewer: Viewer) {
    await this.markStaff(viewer, [row.userId]);
    const comments = await this.commentsFor([row.id], viewer);
    return this.toReview(row, viewer, comments.get(row.id) ?? []);
  }
}

/** Drop hidden replies — and, with them, everything written under them. */
function pruneHidden(list: ReviewComment[]): ReviewComment[] {
  return list
    .filter((node) => node.status === "visible")
    .map((node) => ({ ...node, replies: pruneHidden(node.replies) }));
}

/** Every reply in a thread, at any depth. */
function countComments(list: ReviewComment[]): number {
  let total = 0;
  for (const item of list) {
    total += 1 + countComments(item.replies);
  }
  return total;
}
