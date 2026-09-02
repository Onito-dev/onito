# syntax=docker/dockerfile:1
# Onito publisher panel (standalone Next.js) — build context: repository root.
# Output: standalone server on PORT 3002.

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

# ── builder ──────────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/publisher-panel ./apps/publisher-panel
WORKDIR /app/apps/publisher-panel
ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT=standalone
RUN npm run build

# ── runner ───────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3002 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S nextjs && adduser -S nextjs -G nextjs

COPY --from=builder --chown=nextjs:nextjs /app/apps/publisher-panel/.next/standalone ./
COPY --from=builder --chown=nextjs:nextjs /app/apps/publisher-panel/.next/static ./.next/static

USER nextjs
EXPOSE 3002
CMD ["node", "server.js"]
