/** Parse a positive integer env value, falling back when it is absent/invalid. */
function positiveInt(raw: string | undefined, fallback: number): number {
  const parsed = parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const configuration = () => {
  const rawPort = parseInt(process.env.PORT || "4200", 10);
  return {
    port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 4200,
  // Requests allowed per client IP per window (see main.ts). Configurable
  // because the storefront reaches this API through its own server-side proxy:
  // every storefront visitor then arrives from one IP and shares this single
  // bucket, so a limit tuned for direct API traffic silently caps the whole
  // site. Raise it without a rebuild when the storefront proxies here.
  rateLimitMax: positiveInt(process.env.RATE_LIMIT_MAX, 600),
  rateLimitWindow: process.env.RATE_LIMIT_WINDOW || "1 minute",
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
  // Central OTP & SMS gateway (external project "sms-gateway"). It owns OTP
  // generation, delivery and verification — customer login has no local OTP
  // fallback, so these are required (see auth/otp-gateway.service.ts and the
  // production guard below).
  otpGatewayUrl: process.env.OTP_GATEWAY_URL || "",
  otpGatewayApiKey: process.env.OTP_GATEWAY_API_KEY || "",
  otpGatewayApiSecret: process.env.OTP_GATEWAY_API_SECRET || "",
  // Shared secret with the monitor service: used by @onito/logger to push
  // logs and by GET /api/health/monitor for the deep health check.
  monitorUrl: process.env.MONITOR_URL || "",
  monitorAuthToken: process.env.MONITOR_AUTH_TOKEN || process.env.MONITOR_TOKEN || "",
  // Uploaded product media. `uploadDir` MUST be a mounted volume in production:
  // it lives in the container's writable layer, so without one every redeploy
  // silently deletes every picture the panels uploaded.
  uploadDir: process.env.UPLOAD_DIR || "uploads",
  // Origin used in the URLs the upload endpoint returns. Empty = use the host
  // the caller reached us on, which is all a local dev setup ever needs; set it
  // when panels and the storefront must share one public origin.
  uploadPublicBaseUrl: (process.env.UPLOAD_PUBLIC_BASE_URL || "").replace(/\/+$/, ""),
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

  // Customer login is OTP-only and the OTP lives in the gateway: without it
  // no customer could log in, so refuse to boot rather than serve a deploy
  // whose login is silently broken.
  const gatewayEnv: Array<[string, string]> = [
    ["OTP_GATEWAY_URL", config.otpGatewayUrl],
    ["OTP_GATEWAY_API_KEY", config.otpGatewayApiKey],
    ["OTP_GATEWAY_API_SECRET", config.otpGatewayApiSecret],
  ];
  for (const [name, value] of gatewayEnv) {
    if (!value) problems.push(`${name} is not set (customer OTP login is gateway-only)`);
  }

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