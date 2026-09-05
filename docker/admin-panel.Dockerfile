# syntax=docker/dockerfile:1
# Onito admin panel (standalone Next.js) — build context: repository root.
# Output: standalone server on PORT 3001.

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
COPY apps/admin-panel ./apps/admin-panel
WORKDIR /app/apps/admin-panel
ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT=standalone
RUN npm run build

# Assemble the runtime tree in one place so the runner needs a SINGLE
# COPY --from (newer BuildKit rejects nested/overlapping cross-stage copies).
RUN mkdir -p /out/apps/admin-panel/.next \
 && cp -a .next/standalone/. /out/ \
 && cp -a .next/static /out/apps/admin-panel/.next/static

# ── runner ───────────────────────────────────────────────────────────────────
# NOTE: standalone output for a monorepo sub-app KEEPS the workspace layout:
#   server.js lives at apps/admin-panel/server.js and node_modules stays at /app.
# Running from the app dir lets Node resolve deps by walking up to /app.
WORKDIR /app
ENV NODE_ENV=production PORT=3001 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S nextjs && adduser -S nextjs -G nextjs

COPY --from=builder --chown=nextjs:nextjs /out ./

USER nextjs
EXPOSE 3001
WORKDIR /app/apps/admin-panel
CMD ["node", "server.js"]
