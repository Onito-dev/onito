const rawPort = parseInt(process.env.PORT || "4000", 10);

/**
 * Typed configuration, loaded by @nestjs/config. Some hosts inject PORT=0
 * ("use a random port"); treat that as unset so local dev stays predictable.
 */
export const configuration = () => ({
  port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 4000,
  nodeEnv: process.env.NODE_ENV || "development",
  databaseUrl: process.env.DATABASE_URL || "",
  jwtSecret: process.env.JWT_SECRET || "change-me-in-production",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "15m",
  refreshSecret: process.env.REFRESH_SECRET || "change-me-too",
  refreshExpiresIn: process.env.REFRESH_EXPIRES_IN || "7d",
  cookieSecret: process.env.COOKIE_SECRET || "cookie-secret-change-me",
  corsOrigins: (
    process.env.CORS_ORIGINS ||
    "http://localhost:3000,http://localhost:3001,http://localhost:3002"
  )
    .split(",")
    .map((s) => s.trim()),
  otpTtlSeconds: 120,
  // SMS provider (pattern-based) — see .env.example for the shape.
  // When unset, the backend logs the OTP and returns it as devCode.
  smsApiBaseUrl: process.env.SMS_API_BASE_URL || "",
  smsApiToken: process.env.SMS_API_TOKEN || "",
  smsPatternCode: process.env.SMS_PATTERN_CODE || "",
  smsFromNumber: process.env.SMS_FROM_NUMBER || "+983000505",
});

export type AppConfig = ReturnType<typeof configuration>;