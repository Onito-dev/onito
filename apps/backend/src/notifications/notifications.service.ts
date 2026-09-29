import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, parsePagination } from "../common/utils/pagination";

/** What to say and to whom when an order-domain event happens. */
export interface NotifyOrderOptions {
  /** Notify the publisher members of every publisher whose products are in the order. */
  toPublishers?: boolean;
  /** Notify the order's customer. */
  toCustomer?: boolean;
  type: string;
  titleFa: string;
  bodyFa?: string;
  entityKind: string;
  entityId?: string;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** List the caller's own notifications (newest first), optional unread filter. */
  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);
    const where: Prisma.NotificationWhereInput = { userId: user.id };
    if (typeof query.isRead === "string" && query.isRead) {
      where.isRead = query.isRead === "true";
    }

    const [data, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ isRead: "asc" }, { createdAt: "desc" }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.notification.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  /** Unread count for the caller (badge dot). */
  async unreadCount(user: AuthUser) {
    const count = await this.prisma.notification.count({
      where: { userId: user.id, isRead: false },
    });
    return { count };
  }

  /** Mark one of the caller's own notifications as read. */
  async markRead(id: string, user: AuthUser) {
    const existing = await this.prisma.notification.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      throw new NotFoundException("اعلان یافت نشد.");
    }
    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  /** Mark every unread notification of the caller as read. */
  async markAllRead(user: AuthUser) {
    const res = await this.prisma.notification.updateMany({
      where: { userId: user.id, isRead: false },
      data: { isRead: true },
    });
    return { count: res.count };
  }

  /**
   * Create notifications for order-domain events. Resolves the recipients
   * from the order itself — publisher members for the order's products,
   * and/or the order's customer. Pass a `tx` to run inside the caller's
   * transaction (e.g. order creation); defaults to the shared PrismaService.
   */
  /**
   * Notify ONE user about something outside the order domain (a review decision,
   * a reply on their review, …). Self-notification is the caller's job to skip —
   * being told about your own action is noise.
   */
  async notifyUser(
    userId: string,
    opts: { type: string; titleFa: string; bodyFa?: string; entityKind: string; entityId?: string },
    tx?: Prisma.TransactionClient
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.notification.create({
      data: {
        userId,
        type: opts.type,
        titleFa: opts.titleFa,
        bodyFa: opts.bodyFa ?? null,
        entityKind: opts.entityKind,
        entityId: opts.entityId ?? null,
      },
    });
  }

  async notifyForOrder(
    orderId: string,
    opts: NotifyOrderOptions,
    tx?: Prisma.TransactionClient
  ): Promise<void> {
    const db = tx ?? this.prisma;

    const order = await db.order.findUnique({
      where: { id: orderId },
      select: {
        customer: { select: { userId: true } },
        items: { select: { product: { select: { publisherId: true } } } },
      },
    });
    if (!order) return;

    const userIds = new Set<string>();
    if (opts.toCustomer && order.customer?.userId) {
      userIds.add(order.customer.userId);
    }
    if (opts.toPublishers) {
      const publisherIds = [
        ...new Set(order.items.map((i) => i.product.publisherId).filter(Boolean)),
      ];
      if (publisherIds.length) {
        const members = await db.publisherMember.findMany({
          where: { publisherId: { in: publisherIds } },
          select: { userId: true },
        });
        for (const m of members) userIds.add(m.userId);
      }
    }

    if (userIds.size === 0) return;

    await db.notification.createMany({
      data: [...userIds].map((userId) => ({
        userId,
        type: opts.type,
        titleFa: opts.titleFa,
        bodyFa: opts.bodyFa ?? null,
        entityKind: opts.entityKind,
        entityId: opts.entityId ?? orderId,
      })),
    });
  }
}
