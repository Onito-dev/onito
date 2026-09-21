export const configuration = () => {
  const rawPort = parseInt(process.env.PORT || "4200", 10);
  return {
    port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 4200,
  nodeEnv: process.env.NODE_ENV || "development",
  databaseUrl: process.env.DATABASE_URL || "",
  jwtSecret: process.env.JWT_SECRET || "change-me-in-production",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "15m",
  refreshSecret: process.env.REFRESH_SECRET || "change-me-too",
  refreshExpiresIn: process.env.REFRESH_EXPIRES_IN || "7d",
  cookieSecret: process.env.COOKIE_SECRET || "cookie-secret-change-me",
  corsOrigins: (
    process.env.CORS_ORIGINS ||
    "http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:3003,https://panel.onito.ir,https://admin.onito.ir,https://publisher.onito.ir,https://new.onito.ir"
  )
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean),
  otpTtlSeconds: 120,
  // SMS provider (pattern-based) — see .env.example for the shape.
  // When unset, the backend logs the OTP and returns it as devCode.
  smsApiBaseUrl: process.env.SMS_API_BASE_URL || "",
  smsApiToken: process.env.SMS_API_TOKEN || "",
  smsPatternCode: process.env.SMS_PATTERN_CODE || "",
  smsFromNumber: process.env.SMS_FROM_NUMBER || "+983000505",
  // Central OTP & SMS gateway (external project "sms-gateway") — when all
  // three are set, OTP request/verify is delegated to it instead of the
  // built-in local OTP flow. See apps/backend/src/auth/otp-gateway.service.ts.
  otpGatewayUrl: process.env.OTP_GATEWAY_URL || "",
  otpGatewayApiKey: process.env.OTP_GATEWAY_API_KEY || "",
  otpGatewayApiSecret: process.env.OTP_GATEWAY_API_SECRET || "",
  };
};

export type AppConfig = ReturnType<typeof configuration>;