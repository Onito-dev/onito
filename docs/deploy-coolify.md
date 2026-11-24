# Coolify deployments on a 2-core, 6 GB server

Use a separate Dockerfile application for each service. Keep the repository root
as the build context and select the matching Dockerfile:

| Application | Dockerfile | Exposed port |
| --- | --- | --- |
| Storefront | `docker/store.Dockerfile` | 3000 |
| Backend | `docker/backend.Dockerfile` | 4000 |
| Admin | `docker/admin-panel.Dockerfile` | 3001 |
| Publisher | `docker/publisher-panel.Dockerfile` | 3002 |

Keep the backend's persistent uploads mount as described in
[`deploy-docker.md`](deploy-docker.md#8-persistent-data-volumes).

## Build settings

- In **Servers → your server → Advanced**, set **Concurrent builds** to **1**.
  This queues deployments instead of running multiple installs and compilers
  alongside the live applications on two CPU cores.
- Use normal **Redeploy** so Docker's build cache can be reused. Reserve
  **Force deploy (without cache)** for diagnosing a broken cache.
- In **Advanced → Build**, use manually managed build arguments when available.
  These Dockerfiles declare their build arguments explicitly. Backend secrets
  belong in runtime variables; the storefront consumes `NEXT_PUBLIC_API_URL`,
  `SITE_URL` and `SITE_INDEXABLE` while building.
- Keep source commit injection disabled unless an image actually needs that
  value. Changing a consumed build argument can invalidate cached layers.

The first deployment after dependency or Dockerfile changes can still reinstall
packages. Compare later source-only deployments and check whether the `deps`
install is marked `CACHED` before judging the warm-cache time.

## Limit automatic deployments to relevant files

In **General → Build → Watch Paths**, enter one pattern per line. This filters
Git webhook events; manual deployments still run.

Storefront:

```text
app/**
src/**
public/**
packages/**
package.json
package-lock.json
tsconfig.json
next.config.ts
proxy.mts
postcss.config.mjs
next-env.d.ts
docker/store.Dockerfile
.dockerignore
```

Backend:

```text
apps/backend/**
packages/**
package.json
package-lock.json
docker/backend.Dockerfile
docker/backend-entrypoint.sh
docker/compile-workspace-runtime.cjs
.dockerignore
```

For either panel, watch its own `apps/<panel>/**`, `packages/**`,
the root
`package.json` and `package-lock.json`, its Dockerfile and `.dockerignore`.
For the publisher panel, also watch `src/components/rewards/rewards-manager*`.
Test the filters with a documentation-only commit before relying on them.

## Storefront maintenance mode

For the first rollout, deploy the backend before the storefront and admin
panel. Set the storefront's HTTP health check path in Coolify to `/api/health`.
The storefront returns HTTP 503 to visitors during maintenance and whenever
it cannot verify access with the backend, so checking `/` would mark the
service unhealthy during a planned update.

The storefront's runtime `BACKEND_URL` and the admin panel must point at the
same backend deployment. Verify that `GET /api/v1/storefront-maintenance/access`
on that backend returns HTTP 200. A 404 means the running backend is missing
the route. Redeploy the backend from the current revision before checking the
storefront again. When maintenance is off, the endpoint should return
`"enabled": false` and `"allowed": true`.

In the admin panel, open **تنظیمات → حالت به‌روزرسانی فروشگاه**. Add the
mobile numbers for the storefront accounts that need access, then enable and
save the setting before deploying. Those users sign in to the storefront with
their own accounts. After verifying the release, disable the setting and save.

## Interpreting the supplied 2026-10-28 logs

The storefront completed in about 6 minutes 37 seconds. The backend ran for about
15 minutes and then rolled back; it did not successfully deploy.

| Backend step | Time in the supplied log |
| --- | --- |
| Install dependencies | 146.6 seconds |
| Prisma generation and Nest build | 106.5 seconds |
| Export and unpack the image | 273.5 seconds |

The runtime failed while loading the extensionless `./shipping` import from the
raw `shared-types` TypeScript package. Compiled CommonJS workspace packages fix
that packaging error. A healthy database migration does not establish that the
application process can start; keep the HTTP healthcheck enabled.

The backend runtime now installs only its production workspace dependencies.
Actual image size and deployment time must be measured on the deployment server.

If builds still consume too much of the live server, build images on GitHub
Actions or a dedicated build server and let Coolify pull those images.

References: [server build limits](https://coolify.io/docs/core/infrastructure/servers/manage-server),
[Dockerfile build arguments](https://coolify.io/docs/applications/builds/dockerfile),
[watch paths](https://coolify.io/docs/applications/deployments/automatic-deployments),
[build servers](https://coolify.io/docs/core/infrastructure/servers/build-servers).
