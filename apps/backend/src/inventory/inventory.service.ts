import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { AdjustInventoryBody } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";

/** Stock row exposed by the list endpoint (product-centric view). */
export interface StockRow {
  productId: string;
  titleFa: string;
  titleEn?: string | null;
  slug: string;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  minimumStock: number;
  updatedAt?: Date | null;
}

function toRow(p: Prisma.ProductGetPayload<{ include: { inventory: true } }>): StockRow {
  const inv = p.inventory;
  return {
    productId: p.id,
    titleFa: p.titleFa,
    titleEn: p.titleEn,
    slug: p.slug,
    currentStock: inv?.currentStock ?? 0,
    reservedStock: inv?.reservedStock ?? 0,
    availableStock: (inv?.currentStock ?? 0) - (inv?.reservedStock ?? 0),
    minimumStock: inv?.minimumStock ?? 0,
    updatedAt: inv?.updatedAt ?? null,
  };
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  /**
   * Product-centric stock list (every non-archived product appears, even with
   * no inventory row yet — 0 stock). Filters: lowStock (current ≤ minimum),
   * outOfStock (available ≤ 0). The catalog is small, so filtering happens in
   * memory before pagination.
   */
  async list(query: Record<string, unknown>) {
    const params = parsePagination(query);

    const where: Prisma.ProductWhereInput = { status: { not: "archived" } };
    if (params.search) {
      where.OR = [
        { titleFa: contains(params.search) },
        { titleEn: contains(params.search) },
      ];
    }

    const products = await this.prisma.product.findMany({
      where,
      include: { inventory: true },
    });

    let rows = products.map(toRow);
    if (query.lowStock === "true") {
      rows = rows.filter((r) => r.currentStock <= r.minimumStock);
    }
    if (query.outOfStock === "true") {
      rows = rows.filter((r) => r.availableStock <= 0);
    }

    // Warehouse view: lowest availability first so shortages surface.
    rows.sort((a, b) => a.availableStock - b.availableStock);

    const total = rows.length;
    const data = rows.slice((params.page - 1) * params.pageSize, params.page * params.pageSize);
    return buildPaginated(data, total, params);
  }

  async get(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        inventory: {
          include: { transactions: { orderBy: { createdAt: "desc" }, take: 50 } },
        },
      },
    });
    if (!product) throw new NotFoundException("محصول یافت نشد.");

    return {
      product: { id: product.id, titleFa: product.titleFa, titleEn: product.titleEn, slug: product.slug },
      inventory: product.inventory ? toRow(product) : null,
      transactions: product.inventory?.transactions ?? [],
    };
  }

  async transactions(query: Record<string, unknown>) {
    const params = parsePagination(query);

    const where: Prisma.InventoryTransactionWhereInput = {};
    if (typeof query.productId === "string" && query.productId) where.productId = query.productId;
    if (typeof query.kind === "string" && query.kind) where.kind = query.kind;

    const [data, total] = await Promise.all([
      this.prisma.inventoryTransaction.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: {
          product: {
            include: { product: { select: { id: true, titleFa: true, slug: true } } },
          },
        },
      }),
      this.prisma.inventoryTransaction.count({ where }),
    ]);

    return buildPaginated(data, total, params);
  }

  /**
   * Adjust stock by a signed quantity (positive adds, negative removes).
   * Creates the inventory row on first add; never lets stock go negative.
   * Writes an inventory_transaction and an audit log.
   */
  async adjust(
    productId: string,
    body: AdjustInventoryBody,
    actor: AuthUser,
    ip?: string
  ) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException("محصول یافت نشد.");

    const qty = body.quantity;
    const kind = body.kind ?? (qty > 0 ? "added" : "removed");

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.inventory.findUnique({ where: { productId } });

      let updated: { currentStock: number; reservedStock: number; minimumStock: number };
      if (!existing) {
        if (qty < 0) {
          throw new BadRequestException("موجودی اولیه نمی‌تواند منفی باشد.");
        }
        updated = await tx.inventory.create({
          data: {
            productId,
            currentStock: qty,
            reservedStock: 0,
            minimumStock: body.minimumStock ?? 0,
          },
          select: { currentStock: true, reservedStock: true, minimumStock: true },
        });
      } else {
        const next = existing.currentStock + qty;
        if (next < 0) {
          throw new BadRequestException("موجودی نمی‌تواند منفی شود.");
        }
        updated = await tx.inventory.update({
          where: { productId },
          data: {
            currentStock: next,
            ...(body.minimumStock !== undefined ? { minimumStock: body.minimumStock } : {}),
          },
          select: { currentStock: true, reservedStock: true, minimumStock: true },
        });
      }

      await tx.inventoryTransaction.create({
        data: { productId, actorId: actor.id, kind, quantity: qty, reason: body.reason },
      });

      return updated;
    });

    await this.audit.write({
      actor,
      ip,
      action: "ADJUST_INVENTORY",
      entityKind: "Inventory",
      entityId: productId,
      newValue: { quantity: qty, kind, reason: body.reason, ...result },
    });

    return { productId, ...result, availableStock: result.currentStock - result.reservedStock };
  }
}
