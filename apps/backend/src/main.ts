import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, NestFastifyApplication } from "@nestjs/platform-fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { AppModule } from "./app.module";
import { configuration } from "./config/configuration";
import { serialize } from "./common/utils/serializer";

async function bootstrap() {
  // trustProxy: behind Coolify's Traefik (and ArvanCloud) the socket peer is
  // the proxy, so X-Forwarded-For must be honored — otherwise request.ip (and
  // therefore the rate limiter's bucket) is shared by every real user.
  const adapter = new FastifyAdapter({ trustProxy: true });

  // Fastify-level concerns (kept off the Nest layer): BigInt-safe serializer,
  // signed cookies, and rate limiting. The adapter's instance type conflicts
  // with the plugins' type augmentation, so the plugin refs are cast at this
  // boundary (runtime behaviour is unaffected).
  const raw = adapter.getInstance();
  raw.setReplySerializer(serialize);
  await raw.register(cookie as never, { secret: configuration().cookieSecret });
  // Generous limit: the three panels + storefront + test suites all share
  // one dev machine/IP; 100 req/min is too tight for concurrent dev usage.
  await raw.register(rateLimit as never, { max: 600, timeWindow: "1 minute" });

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter);
  app.setGlobalPrefix("api");
  app.enableCors({
    origin: configuration().corsOrigins,
    credentials: true,
    methods: ["GET", "HEAD", "PUT", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept"],
  });

  const port = configuration().port;
  await app.listen(port, "0.0.0.0");
  // eslint-disable-next-line no-console
  console.log(`NestJS backend (Fastify adapter) listening on http://0.0.0.0:${port}`);
}

bootstrap();