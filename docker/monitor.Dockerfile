# Onito monitor (standalone Next.js), port 3003.
# Build context is the repository root.

FROM node:22-alpine AS deps
WORKDIR /app
ENV NODE_ENV=development
# npm workspaces install exactly the workspaces whose package.json is present,
# so this image installs the monitor plus its @onito/* workspace deps only
# (~117 packages instead of ~438 for the whole monorepo).
COPY package.json package-lock.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/logger/package.json packages/logger/
COPY apps/monitor/package.json apps/monitor/
RUN --mount=type=cache,target=/root/.npm npm ci --include=dev

FROM node:22-alpine AS build
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/monitor ./apps/monitor
WORKDIR /app/apps/monitor
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT=standalone
# Cache mount keeps `.next/cache` across builds so unchanged pages are not
# recompiled on every deploy.
RUN --mount=type=cache,target=/app/apps/monitor/.next/cache npm run build
RUN mkdir -p /out/apps/monitor/.next \
 && cp -a .next/standalone/. /out/ \
 && cp -a .next/static /out/apps/monitor/.next/static

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3003
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S nextjs && adduser -S nextjs -G nextjs \
  && mkdir -p /app/apps/monitor/data \
  && chown nextjs:nextjs /app/apps/monitor/data
COPY --from=build --chown=nextjs:nextjs /out ./
USER nextjs
EXPOSE 3003
WORKDIR /app/apps/monitor
# The monitor persists logs in apps/monitor/data, which docker-compose mounts as
# a named volume. Docker creates a fresh named volume owned by root, so without
# this the nextjs user cannot write and persistence fails silently (mkdir errors
# are swallowed in src/lib/storage.ts).
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3003)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
