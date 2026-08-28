import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";

const KDF_PREFIX = "scrypt";

/** scrypt password hash, format: scrypt$salt$derivedKey (timing-safe verify). */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${KDF_PREFIX}$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [prefix, salt, hash] = stored.split("$");
  if (prefix !== KDF_PREFIX || !salt || !hash) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}