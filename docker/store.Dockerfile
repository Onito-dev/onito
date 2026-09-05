# syntax=docker/dockerfile:1
# Onito storefront (root Next.js app) — build context: repository root.
# Output: standalone Next.js server on PORT 3000.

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

# ── builder: compile the storefront with workspace sources present ──────────
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json tsconfig.json next.config.ts postcss.config.mjs next-env.d.ts ./
COPY packages ./packages
COPY src ./src
COPY app ./app
# env needed at build time: only the public API base used by client components
ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT=standalone
RUN npm run build

# Assemble the runtime tree in one place so the runner needs a SINGLE
# COPY --from (newer BuildKit rejects nested/overlapping cross-stage copies).
RUN mkdir -p /out/.next \
 && cp -a .next/standalone/. /out/ \
 && cp -a .next/static /out/.next/static

# ── runner: minimal standalone server ────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S nextjs && adduser -S nextjs -G nextjs

# NOTE: add `/out/public` to the /out assembly above if the app gains a public/ dir
COPY --from=builder --chown=nextjs:nextjs /out ./

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
