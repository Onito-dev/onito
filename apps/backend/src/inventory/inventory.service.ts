import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { AdjustInventoryBody, BulkAdjustInventoryBody } from "@onito/shared-types";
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

/** A product + quantity pair taken from an order line. */
export type OrderStockLine = { productId: string; quantity: number };

/**
 * What an order's lines should be doing to stock right now.
 *  - `held` — reserved: the order exists but its money is not settled yet
 *  - `sold` — paid: the units have left the shelf
 *  - `none` — cancelled / refunded / deleted: nothing held, nothing sold
 */
export type StockTarget = "held" | "sold" | "none";

/** The ledger `kind` written for each target — and read back to know the state. */
const KIND_FOR_TARGET: Record<StockTarget, string> = {
  held: "reserved",
  sold: "sold",
  none: "released",
};
/** Kinds written by the ORDER engine. Manual `added`/`removed` adjustments are
 *  deliberately absent: they must never be mistaken for an order's state. */
const ORDER_STATE_KINDS = ["reserved", "sold", "released"];
const TARGET_REASON: Record<StockTarget, string> = {
  held: "رزرو برای سفارش",
  sold: "فروش (پرداخت تأییدشده)",
  none: "آزادسازی موجودی سفارش",
};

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

  private publisherScope(user: AuthUser): string | null {
    if (!user.roles.includes("publisher")) return null;
    if (!user.publisherId) {
      throw new ForbiddenException("حساب شما به ناشری متصل نیست.");
    }
    return user.publisherId;
  }

  /**
   * Product-centric stock list (every non-archived product appears, even with
   * no inventory row yet — 0 stock). Filters: lowStock (current ≤ minimum),
   * outOfStock (available ≤ 0). The catalog is small, so filtering happens in
   * memory before pagination.
   */
  async list(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);

    // A publisher only ever sees its OWN games' stock; staff see everything.
    const publisherId = this.publisherScope(user);

    const where: Prisma.ProductWhereInput = {
      status: { not: "archived" },
      ...(publisherId ? { publisherId } : {}),
    };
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

  async get(productId: string, user: AuthUser) {
    const publisherId = this.publisherScope(user);
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        inventory: {
          include: { transactions: { orderBy: { createdAt: "desc" }, take: 50 } },
        },
      },
    });
    if (!product) throw new NotFoundException("محصول یافت نشد.");
    // Isolation: a publisher must not read another publisher's stock.
    if (
      publisherId && product.publisherId !== publisherId
    ) {
      throw new NotFoundException("محصول یافت نشد.");
    }

    return {
      product: { id: product.id, titleFa: product.titleFa, titleEn: product.titleEn, slug: product.slug },
      inventory: product.inventory ? toRow(product) : null,
      transactions: product.inventory?.transactions ?? [],
    };
  }

  async transactions(query: Record<string, unknown>, user: AuthUser) {
    const params = parsePagination(query);

    // Same isolation as the stock list: a publisher sees only its own games
    // (`product` here walks InventoryTransaction → Inventory → Product).
    const publisherId = this.publisherScope(user);
    const where: Prisma.InventoryTransactionWhereInput = publisherId
      ? { product: { product: { publisherId } } }
      : {};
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
   * Isolation: a publisher may only touch its OWN games' stock.
   */
  private async assertOwnership(productId: string, actor: AuthUser) {
    const publisherId = this.publisherScope(actor);
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, titleFa: true, publisherId: true },
    });
    if (!product) throw new NotFoundException("محصول یافت نشد.");
    if (
      publisherId && product.publisherId !== publisherId
    ) {
      throw new BadRequestException("این محصول به شما تعلق ندارد.");
    }
    return product;
  }

  /**
   * Apply ONE stock change inside a transaction and write its ledger row.
   *
   * `mode` decides how `quantity` is read:
   *  - `delta` (default) — signed change (positive adds, negative removes)
   *  - `set`             — the ABSOLUTE counted stock (انبارگردانی); 0 allowed
   *
   * `minimumStock` may be sent on its own to update only the low-stock
   * threshold. On an UNTRACKED product (no inventory row) a threshold alone is
   * meaningless, so it is ignored rather than creating a row — creating one
   * would silently turn an unlimited product into an out-of-stock one.
   */
  private async applyWithin(
    tx: Prisma.TransactionClient,
    productId: string,
    body: {
      quantity?: number;
      mode?: "delta" | "set";
      minimumStock?: number;
      reason?: string;
      kind?: string;
    },
    actorId: string
  ): Promise<{ currentStock: number; reservedStock: number; minimumStock: number } | null> {
    const existing = await tx.inventory.findUnique({ where: { productId } });
    const mode = body.mode ?? "delta";
    const prev = existing?.currentStock ?? 0;

    // Threshold-only edit on an untracked product: nothing to update.
    if (body.quantity === undefined) {
      if (!existing) return null;
      return tx.inventory.update({
        where: { productId },
        data: { minimumStock: body.minimumStock ?? existing.minimumStock },
        select: { currentStock: true, reservedStock: true, minimumStock: true },
      });
    }

    const next = mode === "set" ? body.quantity : prev + body.quantity;
    if (next < 0) throw new BadRequestException("موجودی نمی‌تواند منفی شود.");

    let updated: { currentStock: number; reservedStock: number; minimumStock: number };
    if (!existing) {
      // The first stock change CREATES the row, which is what makes the product
      // tracked from now on.
      updated = await tx.inventory.create({
        data: {
          productId,
          currentStock: next,
          reservedStock: 0,
          minimumStock: body.minimumStock ?? 0,
        },
        select: { currentStock: true, reservedStock: true, minimumStock: true },
      });
    } else {
      if (next < existing.reservedStock) {
        throw new BadRequestException(
          "موجودی نمی‌تواند کمتر از مقدار رزروشدهٔ سفارش‌های در جریان باشد."
        );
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

    const delta = next - prev;
    if (delta !== 0) {
      await tx.inventoryTransaction.create({
        data: {
          productId,
          actorId,
          kind: body.kind ?? (mode === "set" ? "manual" : delta > 0 ? "added" : "removed"),
          quantity: delta,
          reason: body.reason,
        },
      });
    }
    return updated;
  }

  /**
   * Adjust stock. `delta` mode is a signed change (positive adds, negative
   * removes); `set` mode records an absolute stocktake. `minimumStock` can be
   * sent alone to change only the low-stock threshold. Creates the inventory
   * row on the first real movement; never lets stock go negative. Writes an
   * inventory_transaction and an audit log.
   */
  async adjust(productId: string, body: AdjustInventoryBody, actor: AuthUser, ip?: string) {
    await this.assertOwnership(productId, actor);

    const result = await this.prisma.$transaction((tx) =>
      this.applyWithin(tx, productId, body, actor.id)
    );

    const row = result ?? {
      currentStock: 0,
      reservedStock: 0,
      minimumStock: body.minimumStock ?? 0,
    };

    await this.audit.write({
      actor,
      ip,
      action: "ADJUST_INVENTORY",
      entityKind: "Inventory",
      entityId: productId,
      newValue: {
        quantity: body.quantity,
        mode: body.mode ?? "delta",
        kind: body.kind,
        reason: body.reason,
        ...row,
      },
    });

    return { productId, ...row, availableStock: row.currentStock - row.reservedStock };
  }

  /**
   * Edit several products' stock in one request (bulk/batch). Every product is
   * validated for ownership BEFORE anything is written, so a publisher cannot
   * half-apply an edit that touches a game it does not own.
   */
  async bulkAdjust(body: BulkAdjustInventoryBody, actor: AuthUser, ip?: string) {
    const ids = [...new Set(body.items.map((i) => i.productId))];
    for (const id of ids) await this.assertOwnership(id, actor);

    const rows = await this.prisma.$transaction(async (tx) => {
      const out: Array<{
        productId: string;
        currentStock: number;
        reservedStock: number;
        minimumStock: number;
        availableStock: number;
      }> = [];
      for (const item of body.items) {
        const applied = await this.applyWithin(tx, item.productId, item, actor.id);
        if (applied) {
          out.push({
            productId: item.productId,
            ...applied,
            availableStock: applied.currentStock - applied.reservedStock,
          });
        }
      }
      return out;
    });

    await this.audit.write({
      actor,
      ip,
      action: "BULK_ADJUST_INVENTORY",
      entityKind: "Inventory",
      entityId: ids[0],
      newValue: { count: body.items.length, items: body.items },
    });

    return { updated: rows.length, rows };
  }

  // ── Order-driven stock ────────────────────────────────────────────────
  //
  // The inventory table used to be an island: nothing reserved or deducted
  // stock when a game sold, so a product at 0 kept selling forever. These two
  // methods connect it to the order lifecycle, and they are IDEMPOTENT — every
  // movement is recorded in `inventory_transactions` keyed by the order, so the
  // current state is read back from the ledger instead of being guessed. A
  // retried approval or a double-fired cancel therefore cannot move stock twice.

  /** Repeated lines of one product are summed — an order can list it twice. */
  private static foldLines(lines: OrderStockLine[]): Map<string, number> {
    const folded = new Map<string, number>();
    for (const line of lines) {
      folded.set(line.productId, (folded.get(line.productId) ?? 0) + line.quantity);
    }
    return folded;
  }

  /**
   * The state an order currently holds for one product, read from the ledger.
   * `quantity` is how many units the last movement involved.
   */
  private async orderState(
    db: Prisma.TransactionClient,
    orderId: string,
    productId: string
  ): Promise<{ target: StockTarget; quantity: number }> {
    const last = await db.inventoryTransaction.findFirst({
      where: { orderId, productId, kind: { in: ORDER_STATE_KINDS } },
      orderBy: { createdAt: "desc" },
      select: { kind: true, quantity: true },
    });
    if (!last) return { target: "none", quantity: 0 };
    const target: StockTarget =
      last.kind === "reserved" ? "held" : last.kind === "sold" ? "sold" : "none";
    return { target, quantity: Math.abs(last.quantity) };
  }

  /**
   * Throw unless every TRACKED product in `lines` has enough AVAILABLE stock.
   *
   * A product with NO inventory row is NOT tracked: it never blocks a sale and
   * nothing is moved for it. This rule is essential — most catalog products
   * predate the inventory module, so treating "no row" as zero stock would make
   * the entire store unbuyable. Only a row that exists can run out.
   *
   * `excludeOrderId` adds back what THAT order already holds, so editing an
   * order does not count its own reservation against it.
   */
  async assertOrderable(
    db: Prisma.TransactionClient,
    lines: OrderStockLine[],
    excludeOrderId?: string
  ): Promise<void> {
    for (const [productId, quantity] of InventoryService.foldLines(lines)) {
      const inventory = await db.inventory.findUnique({ where: { productId } });
      if (!inventory) continue; // untracked → always orderable

      let reserved = inventory.reservedStock;
      if (excludeOrderId) {
        const own = await this.orderState(db, excludeOrderId, productId);
        if (own.target === "held") reserved -= own.quantity;
      }

      const available = inventory.currentStock - reserved;
      if (available < quantity) {
        const product = await db.product.findUnique({
          where: { id: productId },
          select: { titleFa: true },
        });
        throw new BadRequestException(
          available <= 0
            ? `«${product?.titleFa ?? "کالا"}» موجود نیست.`
            : `موجودی «${product?.titleFa ?? "کالا"}» کافی نیست؛ فقط ${available} عدد قابل فروش است.`
        );
      }
    }
  }

  /**
   * Reconcile ONE order's stock to `target` (see `StockTarget`). Safe to call
   * repeatedly: it first undoes whatever the previous state applied, then
   * applies the new one, and records both in the ledger, so a retry is a no-op.
   */
  async syncOrderStock(
    db: Prisma.TransactionClient,
    orderId: string,
    target: StockTarget,
    actorId?: string
  ): Promise<void> {
    // Imported orders were sold outside this stock ledger. Collecting their
    // remaining installments must not reserve or sell the goods a second time,
    // nor may cancelling/refunding them manufacture stock in this warehouse.
    // The release_imported_order_reservations migration removes old holds.
    const order = await db.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { wpOrderId: true, allowUnavailable: true },
    });
    if (order.wpOrderId !== null) return;

    const items = await db.orderItem.findMany({
      where: { orderId },
      select: { productId: true, quantity: true },
    });

    for (const [productId, quantity] of InventoryService.foldLines(items)) {
      const applied = await this.orderState(db, orderId, productId);
      // Nothing to do when the state already matches — including the common
      // "already released" case, which is what makes cancels idempotent.
      if (
        applied.target === target &&
        (target === "none" || applied.quantity === quantity)
      ) {
        continue;
      }

      const inventory = await db.inventory.findUnique({ where: { productId } });
      if (!inventory) continue; // untracked: nothing moves

      let currentStock = inventory.currentStock;
      let reservedStock = inventory.reservedStock;

      // 1) Undo the previous state.
      if (applied.target === "held") reservedStock -= applied.quantity;
      else if (applied.target === "sold") currentStock += applied.quantity;

      // 2) Apply the new one. A manual order (`allowUnavailable`) may carry a
      // line the warehouse cannot cover: that line is left untouched — no
      // reservation, no sale — instead of failing the whole order. Every other
      // line keeps the strict accounting below.
      if (target === "held") {
        if (order.allowUnavailable && currentStock - reservedStock < quantity) continue;
        reservedStock += quantity;
      } else if (target === "sold") {
        if (order.allowUnavailable && currentStock < quantity) continue;
        currentStock -= quantity;
      }

      if (currentStock < 0 || reservedStock < 0) {
        throw new BadRequestException(
          "موجودی انبار برای این تغییر کافی نیست."
        );
      }

      await db.inventory.update({
        where: { productId },
        data: { currentStock, reservedStock },
      });
      await db.inventoryTransaction.create({
        data: {
          productId,
          actorId: actorId ?? null,
          kind: KIND_FOR_TARGET[target],
          quantity,
          orderId,
          reason: TARGET_REASON[target],
        },
      });
    }
  }
}
