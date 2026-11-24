import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CreatePublisherBody, UpdatePublisherBody } from "@onito/shared-types";
import { DEFAULT_PUBLISHER_PERMISSIONS } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { hashPassword } from "../auth/crypto.util";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";
import { isForeignKeyViolation, withUniqueConflict } from "../common/utils/prisma-errors";

import { provisionBambooFirstPurchase } from "../rewards/site-medals";

const PUBLISHER_UPDATE_FIELDS = [
  "slug", "nameFa", "nameEn", "logoUrl", "bannerUrl", "descriptionFa", "website",
  "city", "foundedYear", "isVerified", "status", "sharePercent",
  "bankCardNumber", "bankSheba", "bankAccountHolder",
  "contactPerson", "contactEmail", "contactPhone",
] as const;

@Injectable()
export class PublishersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async list(query: Record<string, unknown>) {
    const params = parsePagination(query);

    const where: Prisma.PublisherWhereInput = {};
    if (params.search) {
      where.OR = [
        { nameFa: contains(params.search) },
        { nameEn: contains(params.search) },
      ];
    }
    if (typeof query.status === "string" && query.status) where.status = query.status;

    const [data, total] = await Promise.all([
      this.prisma.publisher.findMany({
        where,
        orderBy: params.orderBy as Prisma.PublisherOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.publisher.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  async get(id: string) {
    const publisher = await this.prisma.publisher.findUnique({
      where: { id },
      include: {
        members: {
          include: { user: true },
          take: 1,
        },
      },
    });
    if (!publisher) throw new NotFoundException("ناشر یافت نشد.");

    const payloadObj =
      publisher.payload && typeof publisher.payload === "object"
        ? (publisher.payload as Record<string, unknown>)
        : {};
    const creds = payloadObj.credentials as
      | { phone?: string; plainPassword?: string; lastChangedAt?: string }
      | undefined;
    const member = publisher.members?.[0];
    const user = member?.user;

    const credentials = {
      publisherId: publisher.id,
      publisherName: publisher.nameFa,
      phone: creds?.phone ?? user?.phone ?? publisher.contactPhone ?? null,
      plainPassword: creds?.plainPassword ?? null,
      hasPassword: Boolean(user?.passwordHash || creds?.plainPassword),
      user: user
        ? {
            id: user.id,
            phone: user.phone,
            displayName: user.displayName,
            status: user.status,
            lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
          }
        : null,
    };

    const permissions = Array.isArray(payloadObj.permissions)
      ? (payloadObj.permissions as string[])
      : DEFAULT_PUBLISHER_PERMISSIONS;

    return {
      ...publisher,
      permissions,
      credentials,
    };
  }

  async getCredentials(id: string) {
    const res = await this.get(id);
    return res.credentials;
  }

  async updateCredentials(
    id: string,
    body: { phone?: string; password?: string },
    actor: AuthUser,
    ip?: string
  ) {
    const publisher = await this.prisma.publisher.findUnique({
      where: { id },
      include: {
        members: {
          include: { user: true },
        },
      },
    });
    if (!publisher) throw new NotFoundException("ناشر یافت نشد.");

    const payloadObj =
      publisher.payload && typeof publisher.payload === "object"
        ? (publisher.payload as Record<string, unknown>)
        : {};
    const creds = payloadObj.credentials as
      | { phone?: string; plainPassword?: string; lastChangedAt?: string }
      | undefined;

    const rawPhone = (
      body.phone?.trim() ||
      creds?.phone ||
      publisher.contactPhone?.trim() ||
      publisher.members?.[0]?.user?.phone
    )?.trim();

    if (!rawPhone) {
      throw new BadRequestException("شماره موبایل جهت ورود به پنل ناشر الزامی است.");
    }
    const phone = rawPhone.replace(/[\s-]/g, "");

    const newPassword = body.password?.trim();
    if (newPassword && newPassword.length < 4) {
      throw new BadRequestException("رمز عبور باید حداقل ۴ کاراکتر باشد.");
    }

    let plainPassword = newPassword || creds?.plainPassword || null;
    let passwordHash: string | undefined = newPassword ? hashPassword(newPassword) : undefined;

    if (!passwordHash && !publisher.members?.[0]?.user?.passwordHash) {
      plainPassword = plainPassword || "Onito-1234";
      passwordHash = hashPassword(plainPassword);
    }

    // Check if a user with this phone exists in the database
    const userWithPhone = await this.prisma.user.findUnique({ where: { phone } });
    let targetUser: any;

    if (userWithPhone) {
      targetUser = userWithPhone;

      if (passwordHash) {
        targetUser = await this.prisma.user.update({
          where: { id: targetUser.id },
          data: {
            passwordHash,
            status: "active",
          },
        });
      }

      const publisherRole = await this.prisma.role.findUnique({
        where: { slug: "publisher" },
      });
      if (publisherRole) {
        await this.prisma.userRole.upsert({
          where: {
            userId_roleId: { userId: targetUser.id, roleId: publisherRole.id },
          },
          update: {},
          create: { userId: targetUser.id, roleId: publisherRole.id },
        });
      }

      const existingMember = publisher.members?.[0];
      if (existingMember && existingMember.userId !== targetUser.id) {
        await this.prisma.publisherMember.deleteMany({
          where: { publisherId: publisher.id },
        });
      }

      await this.prisma.publisherMember.upsert({
        where: {
          publisherId_userId: { publisherId: publisher.id, userId: targetUser.id },
        },
        update: {},
        create: { publisherId: publisher.id, userId: targetUser.id },
      });
    } else {
      const existingMember = publisher.members?.[0];
      if (existingMember) {
        targetUser = await this.prisma.user.update({
          where: { id: existingMember.userId },
          data: {
            phone,
            ...(passwordHash ? { passwordHash } : {}),
            status: "active",
          },
        });
      } else {
        targetUser = await this.prisma.user.create({
          data: {
            phone,
            displayName: publisher.nameFa,
            passwordHash: passwordHash || hashPassword("Onito-1234"),
            status: "active",
          },
        });

        const publisherRole = await this.prisma.role.findUnique({
          where: { slug: "publisher" },
        });
        if (publisherRole) {
          await this.prisma.userRole.create({
            data: { userId: targetUser.id, roleId: publisherRole.id },
          });
        }

        await this.prisma.publisherMember.create({
          data: { publisherId: publisher.id, userId: targetUser.id },
        });
      }
    }

    const currentPayload =
      publisher.payload && typeof publisher.payload === "object"
        ? (publisher.payload as Record<string, unknown>)
        : {};
    const updatedPayload = {
      ...currentPayload,
      credentials: {
        phone,
        plainPassword: plainPassword ?? creds?.plainPassword ?? null,
        lastChangedAt: new Date().toISOString(),
      },
    };

    await this.prisma.publisher.update({
      where: { id: publisher.id },
      data: {
        payload: updatedPayload,
        contactPhone: phone,
      },
    });

    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_PUBLISHER_CREDENTIALS",
      entityKind: "Publisher",
      entityId: publisher.id,
      newValue: { phone, passwordSet: Boolean(newPassword) },
    });

    return this.getCredentials(publisher.id);
  }

  async create(body: CreatePublisherBody, actor: AuthUser, ip?: string) {
    const data: Prisma.PublisherCreateInput = { slug: body.slug, nameFa: body.nameFa };
    for (const f of PUBLISHER_UPDATE_FIELDS) {
      if (f !== "slug" && f !== "nameFa" && body[f as keyof CreatePublisherBody] !== undefined) {
        (data as Record<string, unknown>)[f] = body[f as keyof CreatePublisherBody];
      }
    }

    if (body.permissions !== undefined) {
      data.payload = {
        permissions: body.permissions,
      };
    }

    // `slug` is unique — a duplicate publisher slug is a 409, not a 500.
    const publisher = await withUniqueConflict("ناشر", () =>
      this.prisma.$transaction(async tx => {
        const created = await tx.publisher.create({ data });
        await provisionBambooFirstPurchase(tx, created);
        return created;
      })
    );
    await this.audit.write({
      actor,
      ip,
      action: "CREATE_PUBLISHER",
      entityKind: "Publisher",
      entityId: publisher.id,
      newValue: { nameFa: publisher.nameFa, slug: publisher.slug },
    });
    return publisher;
  }

  async update(id: string, body: UpdatePublisherBody, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.publisher.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("ناشر یافت نشد.");

    const data: Prisma.PublisherUpdateInput = {};
    for (const f of PUBLISHER_UPDATE_FIELDS) {
      if (body[f as keyof UpdatePublisherBody] !== undefined) {
        (data as Record<string, unknown>)[f] = body[f as keyof UpdatePublisherBody];
      }
    }

    if (body.permissions !== undefined) {
      const currentPayload =
        existing.payload && typeof existing.payload === "object"
          ? (existing.payload as Record<string, unknown>)
          : {};
      data.payload = {
        ...currentPayload,
        permissions: body.permissions,
      };
    }

    const publisher = await withUniqueConflict("ناشر", () =>
      this.prisma.$transaction(async tx => {
        const updated = await tx.publisher.update({ where: { id }, data });
        await provisionBambooFirstPurchase(tx, updated);
        return updated;
      })
    );

    const hasPanelPassword =
      body.panelPassword !== undefined &&
      body.panelPassword !== null &&
      body.panelPassword.trim() !== "";
    const hasPanelPhone =
      body.panelPhone !== undefined &&
      body.panelPhone !== null &&
      body.panelPhone.trim() !== "";

    if (hasPanelPassword || hasPanelPhone) {
      await this.updateCredentials(
        id,
        {
          password: hasPanelPassword ? body.panelPassword!.trim() : undefined,
          phone: hasPanelPhone ? body.panelPhone!.trim() : body.contactPhone?.trim(),
        },
        actor,
        ip
      );
    }

    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_PUBLISHER",
      entityKind: "Publisher",
      entityId: id,
      previousValue: { nameFa: existing.nameFa, status: existing.status },
      newValue: { nameFa: publisher.nameFa, status: publisher.status },
    });

    if (body.permissions !== undefined) {
      await this.audit.write({
        actor,
        ip,
        action: "UPDATE_PUBLISHER_PERMISSIONS",
        entityKind: "Publisher",
        entityId: id,
        previousValue: {
          permissions: (existing.payload as Record<string, unknown> | null)?.permissions ?? null,
        },
        newValue: { permissions: body.permissions },
      });
    }

    return this.get(id);
  }

  /**
   * "Delete" a publisher — which is only possible when NOTHING references it.
   *
   * products / campaigns / settlements all hold a RESTRICT foreign key to the
   * publisher, so a hard delete of a publisher that has any of them raised a raw
   * Prisma P2003 → the admin panel showed «Internal server error» and the
   * publisher was neither deleted nor deactivated. That is the reported «ناشر را
   * نمیشود حذف یا غیرفعال کرد».
   *
   * Rule: a publisher that owns any history (products, campaigns, financial
   * settlements) is DEACTIVATED (`status: "closed"`) so the storefront stops
   * selling it while the sales/financial history stays intact. A publisher with
   * no references at all is really deleted. The FK check is also the fallback
   * when some relation we do not count yet still blocks the delete.
   */
  async remove(id: string, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.publisher.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            products: true,
            campaigns: true,
            settlements: true,
            // Issued discount codes are history too: the coupons' FK is
            // RESTRICT, so deleting a publisher that minted codes would fail
            // (and take the codes down with it). Deactivating keeps both.
            coupons: true,
          },
        },
      },
    });
    if (!existing) throw new NotFoundException("ناشر یافت نشد.");

    const referenced =
      existing._count.products > 0 ||
      existing._count.campaigns > 0 ||
      existing._count.settlements > 0 ||
      existing._count.coupons > 0;

    if (!referenced) {
      try {
        await this.prisma.publisherMember.deleteMany({ where: { publisherId: id } });
        await this.prisma.publisher.delete({ where: { id } });
        await this.audit.write({
          actor,
          ip,
          action: "DELETE_PUBLISHER",
          entityKind: "Publisher",
          entityId: id,
          previousValue: { nameFa: existing.nameFa },
        });
        return { id, deleted: true as const, deactivated: false as const };
      } catch (err) {
        // Something we do not count still points at this publisher — deactivate
        // instead of failing the admin's action.
        if (!isForeignKeyViolation(err)) throw err;
      }
    }

    const publisher = await this.prisma.publisher.update({
      where: { id },
      data: { status: "closed" },
    });
    await this.audit.write({
      actor,
      ip,
      action: "DEACTIVATE_PUBLISHER",
      entityKind: "Publisher",
      entityId: id,
      previousValue: { status: existing.status },
      newValue: { status: publisher.status },
    });
    return { id, status: publisher.status, deleted: false as const, deactivated: true as const };
  }
}