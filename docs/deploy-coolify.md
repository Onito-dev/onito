# Onito — Coolify Deployment Guide (Docker)

This repo deploys as **4 containers** defined in `docker-compose.coolify.yml`:

| Service | Dockerfile | Port | Public URL |
|---|---|---|---|
| `storefront` | `docker/store.Dockerfile` | 3000 | `https://new.onito.ir` |
| `backend` | `docker/backend.Dockerfile` | 4000 | `https://api.onito.ir` |
| `admin` | `docker/admin-panel.Dockerfile` | 3001 | `https://admin.onito.ir` |
| `publisher` | `docker/publisher-panel.Dockerfile` | 3002 | `https://publisher.onito.ir` |

All images are self-contained multi-stage builds (node:22-alpine). The
`@onito/*` workspace packages ship raw TypeScript, so their sources are
copied into runtime images where required.

---

## 1. One-time: DNS

In your DNS provider (ArvanCloud), add **A records** pointing to the server IP:

```
api.onito.ir        A    <SERVER_IP>
admin.onito.ir      A    <SERVER_IP>
publisher.onito.ir  A    <SERVER_IP>
```

`new.onito.ir` already exists. If ArvanCloud proxies `new.onito.ir`, either
proxy the new subdomains too (then only ports 80/443 must be open) or leave
them DNS-only — Coolify's Traefik issues Let's Encrypt certificates itself
when ports 80/443 reach the server.

## 2. Create the stack in Coolify

1. **New Resource → Docker Compose** → select the `Onito-dev/onito` repo,
   branch `main`, compose file `docker-compose.coolify.yml`.
2. Coolify will show **4 services**. Set their domains (Domain field):
   - `storefront` → `https://new.onito.ir`
   - `backend` → `https://api.onito.ir`
   - `admin` → `https://admin.onito.ir`
   - `publisher` → `https://publisher.onito.ir`
3. In the **Environment Variables** editor of the stack, add (stack-level;
   they flow into `backend`):

```
DATABASE_URL=postgres://avnadmin:<PASSWORD>@pg-b5fa672-armangamemaker-b699.b.aivencloud.com:13350/defaultdb?sslmode=require
JWT_SECRET=<long-random-string>
REFRESH_SECRET=<another-long-random-string>
COOKIE_SECRET=<another-long-random-string>
CORS_ORIGINS=https://new.onito.ir,https://admin.onito.ir,https://publisher.onito.ir
# Optional SMS provider:
# SMS_API_BASE_URL=...
# SMS_API_TOKEN=...
# SMS_PATTERN_CODE=...
```

   > Build args `STOREFRONT_NEXT_PUBLIC_API_URL` / `PANELS_NEXT_PUBLIC_API_URL`
   > default to `https://api.onito.ir/api` — change them only if the API
   > domain differs. These are **build-time** values (baked into the client
   > bundle), so changing them requires a rebuild.

4. **Deploy.** First build takes a few minutes (npm ci + 4 builds).

## 3. Run database migrations (first deploy & after schema changes)

The backend container ships the Prisma CLI files but migrations are **not**
run automatically. From Coolify's terminal for the `backend` service run:

```sh
npx prisma migrate deploy
```

Only run the demo seed locally / on purpose — it creates demo accounts.

## 4. Verify (smoke tests)

```sh
curl -s https://api.onito.ir/api/health           # {"status":"ok",...}
curl -sI https://new.onito.ir | head -1            # HTTP/2 200
curl -sI https://admin.onito.ir | head -1          # HTTP/2 200/307
curl -sI https://publisher.onito.ir | head -1      # HTTP/2 200/307
```

Then log into each panel with real accounts:

| Panel | URL | Test account |
|---|---|---|
| Admin | `https://admin.onito.ir` | `09120000000` / (set via admin) |
| Publisher | `https://publisher.onito.ir` | publisher accounts from the DB |

## 5. How the pieces talk

```
Browser ──> new.onito.ir ──────────> storefront (Next.js :3000)
             │  server-side /api/* proxies ──(docker net)──> backend :4000
Browser ──> api.onito.ir ──────────> backend  (NestJS :4000)   [panels + direct API]
Browser ──> admin.onito.ir ────────> admin    (Next.js :3001) ──> api.onito.ir/api (CORS)
Browser ──> publisher.onito.ir ────> publisher(Next.js :3002) ──> api.onito.ir/api (CORS)
```

- `BACKEND_URL=http://backend:4000` (set in compose) is used **server-side**
  by the storefront proxies.
- Panels call the API directly from the browser via
  `NEXT_PUBLIC_API_URL=https://api.onito.ir/api` — hence `CORS_ORIGINS` must
  list all three browser origins (already default in the compose file).

## 6. Notes & gotchas

- **Healthchecks** are defined per service; Coolify waits for the backend to
  be healthy before starting the panels (depends_on + healthy).
- **Standalone Next.js**: the three Next apps emit `.next/standalone`
  (self-contained `server.js`) when built with `NEXT_OUTPUT=standalone`,
  which the Dockerfiles set in their builder stages. Local builds without
  that env stay unchanged.
- Secrets stay in Coolify's encrypted env store; nothing is committed.
- Rollback: Coolify keeps previous images; use "Redeploy" / restart.

## 7. Updating

Push to `main` → in Coolify press **Deploy** (or configure a Webhook for
auto-deploy). Migrations: repeat step 3 when `prisma/schema.prisma` changed.
