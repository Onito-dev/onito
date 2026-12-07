import "reflect-metadata";
import { maxBggUpload } from './community/bgg-ranks';
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, NestFastifyApplication } from "@nestjs/platform-fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { AppModule } from "./app.module";
import { assertProductionConfig, configuration } from "./config/configuration";
import { serialize } from "./common/utils/serializer";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { backendLogger } from "@onito/logger";

async function bootstrap() {
  // trustProxy: behind Coolify's Traefik (and ArvanCloud) the socket peer is
  // the proxy, so X-Forwarded-For must be honored — otherwise request.ip (and
  // therefore the rate limiter's bucket) is shared by every real user.
  // Trust only the hops WE run (TRUST_PROXY_HOPS, default 1 = Traefik). With
  // `true` every entry was trusted, so request.ip became whatever a client
  // wrote into X-Forwarded-For and the rate limit could be dodged per request.
  const trustedHops = configuration().trustProxyHops;
  const adapter = new FastifyAdapter({
    trustProxy: (_address: string, hop: number) => hop < trustedHops,
    bodyLimit: 6 * 1024 * 1024,
  });

  // Fastify-level concerns (kept off the Nest layer): BigInt-safe serializer,
  // signed cookies, and rate limiting. The adapter's instance type conflicts
  // with the plugins' type augmentation, so the plugin refs are cast at this
  // boundary (runtime behaviour is unaffected).
  const raw = adapter.getInstance();
  raw.setReplySerializer(serialize);
  await raw.register(cookie as never, { secret: configuration().cookieSecret });
  // Generous limit: the three panels + storefront + test suites all share
  // one dev machine/IP; 100 req/min is too tight for concurrent dev usage.
  // Overridable (RATE_LIMIT_MAX / RATE_LIMIT_WINDOW) because the storefront
  // proxies to this API server-side, so all of its visitors share one bucket.
  await raw.register(rateLimit as never, {
    max: configuration().rateLimitMax,
    timeWindow: configuration().rateLimitWindow,
  });
  // Image uploads arrive as RAW bytes (`Content-Type: image/*`), which Fastify
  // rejects with 415 out of the box. Collecting them as a Buffer here is what
  // lets the upload route stay dependency-free — no multipart plugin. The
  // per-parser limit is the real ceiling; the service re-checks it anyway.
  raw.addContentTypeParser(
    /^image\//,
    { parseAs: "buffer", bodyLimit: 8 * 1024 * 1024 },
    (_request, body, done) => done(null, body as Buffer)
  );

  raw.addContentTypeParser(/^audio\//, { parseAs: "buffer", bodyLimit: 80 * 1024 * 1024 }, (_request, body, done) => done(null, body as Buffer));

  raw.addContentTypeParser(
    'application/vnd.onito.bgg-ranks',
    { parseAs: 'buffer', bodyLimit: maxBggUpload },
    (_request, body, done) => done(null, body)
  );

  // High-performance HTTP request logging via Fastify lifecycle hook
  raw.addHook("onResponse", (request, reply, done) => {
    if (request.url === "/api/health" || request.url === "/health") {
      done();
      return;
    }
    const durationMs = Math.round(reply.elapsedTime || 0);
    const status = reply.statusCode;
    const reqInfo = {
      method: request.method,
      url: request.url,
      status,
      durationMs,
      ip: request.ip,
      userAgent: request.headers["user-agent"] as string,
    };

    if (status >= 500) {
      backendLogger.error(`[${status}] ${request.method} ${request.url} (${durationMs}ms)`, { req: reqInfo });
    } else if (durationMs > 1000) {
      backendLogger.warn(`Slow Request: ${request.method} ${request.url} took ${durationMs}ms`, { req: reqInfo });
    } else {
      backendLogger.http(`${request.method} ${request.url} ${status} (${durationMs}ms)`, reqInfo);
    }
    done();
  });

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter);
  app.setGlobalPrefix("api");
  app.useGlobalFilters(new AllExceptionsFilter());
  const configuredOrigins = new Set(configuration().corsOrigins.map((o) => o.toLowerCase().replace(/\/+$/, "")));

  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, docker internal or server-to-server proxies)
      if (!origin) return callback(null, true);

      const normalized = origin.toLowerCase().replace(/\/+$/, "");

      // Match wildcard '*' or explicit configured origins
      if (configuredOrigins.has("*") || configuredOrigins.has(normalized)) {
        return callback(null, true);
      }

      // Automatically allow any onito.ir subdomain (panel.onito.ir, admin.onito.ir, etc.)
      // Credentialed CORS: plain http (or localhost) origins only outside production.
      const production = configuration().nodeEnv === "production";
      const isDomainAllowed = (production
        ? /^https:\/\/([a-zA-Z0-9-]+\.)*onito\.ir$/
        : /^https?:\/\/([a-zA-Z0-9-]+\.)*onito\.ir(:\d+)?$/).test(normalized);
      // Automatically allow local development ports (localhost / 127.0.0.1)
      const isLocalAllowed = !production && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized);

      if (isDomainAllowed || isLocalAllowed) {
        return callback(null, true);
      }

      // Otherwise reject gracefully without throwing a 500 Internal Server Error
      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "HEAD", "PUT", "POST", "PATCH", "DELETE", "OPTIONS"],
    // X-File-Name carries the upload's original name. The panels mostly talk to
    // the API through a same-origin proxy, but a direct cross-origin upload
    // (admin.onito.ir → api.onito.ir) sends a preflight, and a header missing
    // from this list fails that preflight no matter what the route accepts.
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept", "X-File-Name", "X-Audio-Metadata", "X-Account-Id"],
  });

  // Refuse to serve production traffic with the placeholder secrets from
  // .env.example (publicly known → forgeable tokens). This runs AFTER
  // NestFactory.create, because that is when ConfigModule has loaded `.env`
  // into process.env — checking earlier would see an empty environment and
  // reject a correctly configured deploy.
  assertProductionConfig();

  const port = configuration().port;
  await app.listen(port, "0.0.0.0");
  backendLogger.info(`NestJS backend listening on port ${port}`, { port });
  // eslint-disable-next-line no-console
  console.log(`NestJS backend (Fastify adapter) listening on http://0.0.0.0:${port}`);
}

bootstrap();