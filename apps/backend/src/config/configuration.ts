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

/** The placeholder secrets that ship in `.env.example` — public knowledge. */
const INSECURE_DEFAULTS = new Set([
  "change-me-in-production",
  "change-me-too",
  "cookie-secret-change-me",
]);

/**
 * Fail fast instead of accepting traffic in production with development
 * defaults.
 *
 * Every secret has a fallback so a local dev boot needs no `.env` at all — which
 * is exactly why this guard exists: with the fallbacks in place, a misconfigured
 * production deploy would sign JWTs with a publicly known key and anyone could
 * mint an admin token. Called from `main.ts` before the app listens.
 */
export function assertProductionConfig(config: AppConfig = configuration()): void {
  if (config.nodeEnv !== "production") return;

  const problems: string[] = [];
  if (!config.databaseUrl) problems.push("DATABASE_URL is not set");

  const secrets: Array<[string, string]> = [
    ["JWT_SECRET", config.jwtSecret],
    ["REFRESH_SECRET", config.refreshSecret],
    ["COOKIE_SECRET", config.cookieSecret],
  ];
  for (const [name, value] of secrets) {
    if (!value || INSECURE_DEFAULTS.has(value)) {
      problems.push(`${name} is still the placeholder from .env.example`);
    }
  }

  if (problems.length) {
    throw new Error(
      `Refusing to start in production:\n  - ${problems.join("\n  - ")}`,
    );
  }
}