/**
 * Prisma returns BigInt for BIGINT columns; JSON.stringify throws on BigInt.
 * Convert BigInt → Number for the JSON wire format (tomans fit safely in
 * Number.MAX_SAFE_INTEGER at this scale).
 */
export function serialize(payload: unknown): string {
  return JSON.stringify(payload, (_key, value) =>
    typeof value === "bigint" ? Number(value) : value
  );
}