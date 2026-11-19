# Onito storefront (root Next.js app), port 3000.
# Build context is the repository root.

FROM node:22-alpine AS deps
WORKDIR /app
ENV NODE_ENV=development
# Keep the same workspace manifests and install command in all four service
# Dockerfiles so BuildKit can reuse this dependency stage across builds.
COPY package.json package-lock.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/api-client/package.json packages/api-client/
COPY packages/logger/package.json packages/logger/
COPY packages/rich-text/package.json packages/rich-text/
COPY apps/backend/package.json apps/backend/
COPY apps/admin-panel/package.json apps/admin-panel/
COPY apps/publisher-panel/package.json apps/publisher-panel/
# The shared npm cache survives dependency-stage invalidation.
RUN --mount=type=cache,target=/root/.npm npm ci --include=dev --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json tsconfig.json next.config.ts postcss.config.mjs next-env.d.ts proxy.mts ./
COPY packages ./packages
COPY src ./src
COPY app ./app
COPY public ./public
ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ARG SITE_URL=https://onito.ir
ARG SITE_INDEXABLE=true
ENV SITE_URL=$SITE_URL
ENV SITE_INDEXABLE=$SITE_INDEXABLE
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT=standalone
# Cache mount keeps `.next/cache` across builds: a rebuild of unchanged pages
# reuses compiled output instead of redoing the whole Next build.
RUN --mount=type=cache,target=/app/.next/cache npm run build
# Bundle the standalone runtime tree (server.js at the root). The `public`
# folder is NOT included in standalone output — copy it explicitly so
# /placeholder-*.svg and /favicon.ico are served at runtime.
RUN mkdir -p /out/.next \
 && cp -a .next/standalone/. /out/ \
 && cp -a .next/static /out/.next/static \
 && cp -a public /out/public

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S nextjs && adduser -S nextjs -G nextjs
COPY --from=build --chown=nextjs:nextjs /out ./
USER nextjs
EXPOSE 3000
WORKDIR /app
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
