# Onito backend (NestJS + Fastify + Prisma), port 4000.
# Build context is the repository root.
# Workspace packages are compiled to CommonJS for the plain Node.js runtime.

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
# Installed before the big COPYs so a change in the app source does not
# invalidate the (slow) apk layer.
RUN apk add --no-cache openssl
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/backend/node_modules ./apps/backend/node_modules
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/backend ./apps/backend
COPY docker/compile-workspace-runtime.cjs ./docker/compile-workspace-runtime.cjs
WORKDIR /app/apps/backend
# Placeholder database URL: prisma generate only needs the env var present.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
ENV CHECKPOINT_DISABLE=1
# Cache the Prisma engine download across builds (it re-downloads otherwise).
RUN --mount=type=cache,target=/root/.cache/prisma npx prisma generate && npm run build
RUN node /app/docker/compile-workspace-runtime.cjs /out/packages

# Install only the backend's production tree. Prisma and tsx are production
# dependencies because migrations and the optional seed commands run here.
# No Next.js, React, SWC or Nest CLI is copied into the runtime image.
FROM node:22-alpine AS runtime-deps
WORKDIR /app
ENV NODE_ENV=production
ENV CHECKPOINT_DISABLE=1
ENV PRISMA_SKIP_POSTINSTALL_GENERATE=true
RUN apk add --no-cache openssl
COPY package.json package-lock.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/api-client/package.json packages/api-client/
COPY packages/logger/package.json packages/logger/
COPY packages/rich-text/package.json packages/rich-text/
COPY apps/backend/package.json apps/backend/
COPY apps/admin-panel/package.json apps/admin-panel/
COPY apps/publisher-panel/package.json apps/publisher-panel/
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=cache,target=/root/.cache/prisma \
    npm ci --omit=dev --workspace=apps/backend --include-workspace-root=false --no-audit --no-fund \
    && mkdir -p apps/backend/node_modules
# Preserve the generated client and the correct Alpine/OpenSSL query engine.
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
RUN node -e "const backend = require('node:module').createRequire('/app/apps/backend/package.json'); for (const name of ['next', 'react', '@nestjs/cli']) { try { backend.resolve(name); throw new Error(name + ' must not be in the runtime'); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; } }"

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
# Prisma checks for CLI updates on every invocation; skip it so a deploy on a
# network-restricted host does not stall on startup.
ENV CHECKPOINT_DISABLE=1
RUN apk add --no-cache openssl \
  && addgroup -S nestjs && adduser -S nestjs -G nestjs
COPY --from=runtime-deps --chown=nestjs:nestjs /app/node_modules ./node_modules
COPY --from=runtime-deps --chown=nestjs:nestjs /app/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=build --chown=nestjs:nestjs /app/apps/backend/dist ./apps/backend/dist
COPY --from=build --chown=nestjs:nestjs /app/apps/backend/package.json ./apps/backend/package.json
COPY --from=build --chown=nestjs:nestjs /out/packages ./packages
RUN node --no-experimental-strip-types -e "require('./apps/backend/dist/app.module.js')"
COPY --from=build --chown=nestjs:nestjs /app/apps/backend/prisma ./apps/backend/prisma
# Helper imported by prisma/seed.ts so the seed runs inside this image.
COPY --from=build --chown=nestjs:nestjs /app/apps/backend/src/auth/crypto.util.ts ./apps/backend/src/auth/crypto.util.ts
# Applies pending migrations before the API boots, so an image can never run
# against a schema that is missing tables it queries.
COPY docker/backend-entrypoint.sh ./apps/backend/docker-entrypoint.sh
# `text=auto` in .gitattributes can check the script out with CRLF on Windows,
# which makes the kernel reject the shebang — normalize before making it
# executable.
RUN tr -d '\r' < ./apps/backend/docker-entrypoint.sh > ./apps/backend/docker-entrypoint.tmp \
  && mv ./apps/backend/docker-entrypoint.tmp ./apps/backend/docker-entrypoint.sh \
  && chmod 755 ./apps/backend/docker-entrypoint.sh
# Where uploaded product images are written (UPLOAD_DIR). The directory has to
# exist with the right owner IN THE IMAGE: Docker creates a named volume's mount
# point as root, so without this the non-root `nestjs` user cannot write and
# every panel upload fails with EACCES. A volume that is still empty is
# re-initialised from the image on each start, so this also repairs a volume
# created by an earlier image.
RUN mkdir -p /app/apps/backend/uploads \
  && chown nestjs:nestjs /app/apps/backend/uploads
WORKDIR /app/apps/backend
USER nestjs
EXPOSE 4000
# The server only starts listening after the entrypoint has migrated, so the
# health window has to cover the migration phase: 60s of start period plus three
# polls at 15s. Raise the start period together with MIGRATE_MAX_ATTEMPTS and
# MIGRATE_MAX_RECOVERY_ROUNDS if the database is slow to reach.
HEALTHCHECK --interval=15s --timeout=10s --start-period=60s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["./docker-entrypoint.sh"]
