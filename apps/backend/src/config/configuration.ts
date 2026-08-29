const rawPort = parseInt(process.env.PORT || "4000", 10);
const nodeEnv = process.env.NODE_ENV || "development";

/**
 * Typed configuration, loaded by @nestjs/config. Some hosts inject PORT=0
 * ("use a random port"); treat that as unset so local dev stays predictable.
 */
export const configuration = () => ({
  port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 4000,
  nodeEnv,
  isProduction: nodeEnv === "production",
  databaseUrl: process.env.DATABASE_URL || "",
  jwtSecret: process.env.JWT_SECRET || "",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "15m",
  refreshSecret: process.env.REFRESH_SECRET || "",
  refreshExpiresIn: process.env.REFRESH_EXPIRES_IN || "7d",
  cookieSecret: process.env.COOKIE_SECRET || "",
  corsOrigins: (
    process.env.CORS_ORIGINS ||
    (nodeEnv === "production" ? "" : "http://localhost:3000,http://localhost:3001,http://localhost:3002")
  )
    .split(",")
    .map((s) => s.trim()),
  otpTtlSeconds: 120,
  // SMS provider (pattern-based) — see .env.example for the shape.
  // When unset, the backend logs the OTP. It is never returned in production.
  smsApiBaseUrl: process.env.SMS_API_BASE_URL || "",
  smsApiToken: process.env.SMS_API_TOKEN || "",
  smsPatternCode: process.env.SMS_PATTERN_CODE || "",
  smsFromNumber: process.env.SMS_FROM_NUMBER || "+983000505",
});

export type AppConfig = ReturnType<typeof configuration>;