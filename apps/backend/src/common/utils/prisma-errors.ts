import { ConflictException } from "@nestjs/common";

/** Prisma's unique-constraint violation code. */
export const UNIQUE_VIOLATION = "P2002";

export function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string })?.code === UNIQUE_VIOLATION;
}

/** Prisma's foreign-key violation code (a related row still points at the row). */
export const FOREIGN_KEY_VIOLATION = "P2003";

export function isForeignKeyViolation(err: unknown): boolean {
  return (err as { code?: string })?.code === FOREIGN_KEY_VIOLATION;
}

/**
 * The column(s) that collided.
 *
 * Prisma reports `meta.target` as a list of columns (PostgreSQL) or as the
 * constraint name (`products_slug_key`); both shapes are reduced to plain field
 * names so the error can name what is duplicated.
 */
function conflictingFields(err: unknown): string[] {
  const target = (err as { meta?: { target?: unknown } })?.meta?.target;
  if (Array.isArray(target)) return target.map(String);
  if (typeof target === "string") {
    const match = /_(.+)_key$/.exec(target);
    return [match ? match[1] : target];
  }
  return [];
}

/**
 * Run a Prisma write and translate a duplicate value into **409 Conflict**.
 *
 * Without this, every unique column (product slug/sku, publisher slug, campaign
 * slug, payment-plan slug, coupon code, content slug…) turned an ordinary
 * "this name is taken" mistake into an unhandled constraint error → HTTP 500.
 *
 *   await withUniqueConflict("محصول", () => this.prisma.product.create({ data }));
 */
export async function withUniqueConflict<T>(
  label: string,
  write: () => Promise<T>,
  message?: string,
): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (isUniqueViolation(err)) {
      const fields = conflictingFields(err);
      throw new ConflictException(
        message ??
          (fields.length
            ? `${label}: مقدار «${fields.join("، ")}» تکراری است.`
            : `${label}: مقدار تکراری است.`),
      );
    }
    throw err;
  }
}
