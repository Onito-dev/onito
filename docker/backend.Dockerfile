# syntax=docker/dockerfile:1
# Onito backend (NestJS + Fastify + Prisma) — build context: repository root.
# Output: compiled dist on PORT 4000. The @onito/shared-types workspace
# package ships raw TypeScript (its package.json main -> ./src/index.ts and
# it is required at RUNTIME by zod schemas), so its source must stay in the
# runtime image together with hoisted production node_modules.

# ── deps: full workspace install (root lockfile) ────────────────────────────
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/api-client/package.json packages/api-client/
COPY apps/backend/package.json apps/backend/
COPY apps/admin-panel/package.json apps/admin-panel/
COPY apps/publisher-panel/package.json apps/publisher-panel/
RUN npm ci

# ── builder: prisma generate + compile backend ──────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/backend/node_modules ./apps/backend/node_modules
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/backend ./apps/backend
WORKDIR /app/apps/backend
# DATABASE_URL is only needed for prisma generate's engine download check;
# a placeholder keeps it happy without real credentials.
RUN apk add --no-cache openssl
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
RUN npx prisma generate && npm run build

# ── runner: dist + hoisted prod node_modules + raw shared-types source ──────
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=4000
# prisma engines need openssl on alpine
RUN apk add --no-cache openssl
RUN addgroup -S nestjs && adduser -S nestjs -G nestjs

COPY --from=builder --chown=nestjs:nestjs /app/node_modules ./node_modules
COPY --from=builder --chown=nestjs:nestjs /app/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=builder --chown=nestjs:nestjs /app/apps/backend/dist ./apps/backend/dist
COPY --from=builder --chown=nestjs:nestjs /app/apps/backend/package.json ./apps/backend/package.json
# raw TS source required at runtime by @onito/shared-types (zod schemas)
COPY --from=builder --chown=nestjs:nestjs /app/packages ./packages
COPY --from=builder --chown=nestjs:nestjs /app/apps/backend/prisma ./apps/backend/prisma

WORKDIR /app/apps/backend
USER nestjs
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
