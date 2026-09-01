import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CreatePublisherBody, UpdatePublisherBody } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";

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
    const publisher = await this.prisma.publisher.findUnique({ where: { id } });
    if (!publisher) throw new NotFoundException("ناشر یافت نشد.");
    return publisher;
  }

  async create(body: CreatePublisherBody, actor: AuthUser, ip?: string) {
    const data: Prisma.PublisherCreateInput = { slug: body.slug, nameFa: body.nameFa };
    for (const f of PUBLISHER_UPDATE_FIELDS) {
      if (f !== "slug" && f !== "nameFa" && body[f as keyof CreatePublisherBody] !== undefined) {
        (data as Record<string, unknown>)[f] = body[f as keyof CreatePublisherBody];
      }
    }

    const publisher = await this.prisma.publisher.create({ data });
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

    const publisher = await this.prisma.publisher.update({ where: { id }, data });
    await this.audit.write({
      actor,
      ip,
      action: "UPDATE_PUBLISHER",
      entityKind: "Publisher",
      entityId: id,
      previousValue: { nameFa: existing.nameFa, status: existing.status },
      newValue: { nameFa: publisher.nameFa, status: publisher.status },
    });
    return publisher;
  }
}