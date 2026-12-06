# Onito publisher panel (standalone Next.js), port 3002.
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
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/publisher-panel ./apps/publisher-panel
COPY src/components/rewards/rewards-manager.tsx src/components/rewards/rewards-manager.module.css ./src/components/rewards/
WORKDIR /app/apps/publisher-panel
# Optional: bake an absolute API base (e.g. https://api.onito.ir/api) into the
# client bundle. Leave UNSET (default) so the panel uses the same-origin
# /backend-api proxy — no CORS, no dependency on the public API domain.
ARG NEXT_PUBLIC_API_URL=""
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT=standalone
# Cache mount keeps `.next/cache` across builds so unchanged pages are not
# recompiled on every deploy.
RUN --mount=type=cache,target=/app/apps/publisher-panel/.next/cache npm run build
# Bundle the standalone runtime tree (workspace layout is preserved:
# server.js stays at apps/publisher-panel/server.js, node_modules at /app).
RUN mkdir -p /out/apps/publisher-panel/.next \
 && cp -a .next/standalone/. /out/ \
 && cp -a .next/static /out/apps/publisher-panel/.next/static \
 && cp -a public /out/apps/publisher-panel/public

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3002
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
# Runtime (not build-time) address of the backend for the /backend-api proxy
# rewrite. Defaults to the docker-compose service name; override per env.
ENV BACKEND_INTERNAL_URL=http://backend:4000
RUN addgroup -S nextjs && adduser -S nextjs -G nextjs
COPY --from=build --chown=nextjs:nextjs /out ./
USER nextjs
EXPOSE 3002
WORKDIR /app/apps/publisher-panel
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3002)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
