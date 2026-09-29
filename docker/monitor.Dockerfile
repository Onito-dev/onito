# Onito monitor (standalone Next.js), port 3003.
# Build context is the repository root.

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
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/monitor ./apps/monitor
WORKDIR /app/apps/monitor
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT=standalone
RUN npm run build
RUN mkdir -p /out/apps/monitor/.next \
 && cp -a .next/standalone/. /out/ \
 && cp -a .next/static /out/apps/monitor/.next/static

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3003
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S nextjs && adduser -S nextjs -G nextjs
COPY --from=build --chown=nextjs:nextjs /out ./
USER nextjs
EXPOSE 3003
WORKDIR /app/apps/monitor
CMD ["node", "server.js"]
