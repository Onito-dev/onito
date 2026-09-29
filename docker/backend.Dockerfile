# Onito backend (NestJS + Fastify + Prisma), port 4000.
# Build context is the repository root.
# The @onito/shared-types package ships raw TypeScript and is required at
# runtime, so its source stays in the final image together with the
# hoisted production node_modules.

FROM node:22-alpine AS deps
WORKDIR /app
ENV NODE_ENV=development
COPY package.json package-lock.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/api-client/package.json packages/api-client/
COPY packages/logger/package.json packages/logger/
COPY apps/backend/package.json apps/backend/
COPY apps/admin-panel/package.json apps/admin-panel/
COPY apps/publisher-panel/package.json apps/publisher-panel/
COPY apps/monitor/package.json apps/monitor/
# BuildKit cache mount (shared across builds on this daemon, survives layer
# invalidation). Keep this stage byte-identical across the five Dockerfiles
# so the content-addressed build cache is reused instead of reinstalling.
RUN --mount=type=cache,target=/root/.npm npm ci --include=dev

FROM node:22-alpine AS build
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/backend/node_modules ./apps/backend/node_modules
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/backend ./apps/backend
WORKDIR /app/apps/backend
RUN apk add --no-cache openssl
# Placeholder database URL: prisma generate only needs the env var present.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
# Cache the Prisma engine download across builds (it re-downloads otherwise).
RUN --mount=type=cache,target=/root/.cache/prisma npx prisma generate && npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
RUN apk add --no-cache openssl
RUN addgroup -S nestjs && adduser -S nestjs -G nestjs
COPY --from=build --chown=nestjs:nestjs /app/node_modules ./node_modules
COPY --from=build --chown=nestjs:nestjs /app/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=build --chown=nestjs:nestjs /app/apps/backend/dist ./apps/backend/dist
COPY --from=build --chown=nestjs:nestjs /app/apps/backend/package.json ./apps/backend/package.json
COPY --from=build --chown=nestjs:nestjs /app/packages ./packages
COPY --from=build --chown=nestjs:nestjs /app/apps/backend/prisma ./apps/backend/prisma
# Helper imported by prisma/seed.ts so the seed runs inside this image.
COPY --from=build --chown=nestjs:nestjs /app/apps/backend/src/auth/crypto.util.ts ./apps/backend/src/auth/crypto.util.ts
WORKDIR /app/apps/backend
USER nestjs
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
