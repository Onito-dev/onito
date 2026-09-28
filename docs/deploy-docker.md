# Onito — Docker Compose Deployment

Four containers on one host, built from the repo's Dockerfiles:

| Service | Port | Public URL |
|---|---|---|
| `storefront` | 3000 | `https://new.onito.ir` |
| `backend` | 4000 | `https://api.onito.ir` |
| `admin` | 3001 | `https://admin.onito.ir` |
| `publisher` | 3002 | `https://publisher.onito.ir` |

## 1. Get the code on the server

```sh
git clone https://github.com/Onito-dev/onito.git
cd onito
```

## 2. Create the `.env` (secrets — never committed)

```sh
cp .env.docker.example .env
nano .env   # fill DATABASE_URL (Coolify Postgres), JWT_SECRET, REFRESH_SECRET, COOKIE_SECRET
```

`DATABASE_URL` now points at the **Postgres running on the same host**
(the Coolify-created container), not Aiven — see the migration guide in
[`docs/migrate-db.md`](migrate-db.md). Prefer the internal docker-network
hostname (the Postgres container/database name in Coolify) over a public URL.
`CORS_ORIGINS` already defaults to the three public domains.

## 3. Build & run

```sh
docker compose up -d --build
docker compose ps          # all four should show "healthy"
docker compose logs -f backend   # watch the API come up
```

## 4. Database migrations

The backend container applies pending migrations itself: `docker/backend-entrypoint.sh`
runs `npx prisma migrate deploy` before `node dist/main.js`, retrying while the
database finishes starting. Every deploy that includes a new migration therefore
brings its own schema, and an image can no longer query a table the database does
not have yet.

Migrations are idempotent, so the old manual command is still safe and useful as
a recovery step when a deploy is stuck:

```sh
docker compose exec backend npx prisma migrate deploy
```

Set `RUN_MIGRATIONS=false` in `.env` (then rebuild) to opt out — for example when
a separate release job owns migrations, or when running more than one backend
replica, where a single replica should migrate and the rest should not race it.

(Demo seed — only if you want demo data: `docker compose exec backend npx prisma db seed`.)

## 5. Put a reverse proxy in front

Point the domains at the container ports (nginx, Traefik, or your current
ArvanCloud origin setup):

```
new.onito.ir       -> 127.0.0.1:3000
api.onito.ir       -> 127.0.0.1:4000
admin.onito.ir     -> 127.0.0.1:3001
publisher.onito.ir -> 127.0.0.1:3002
```

Terminate TLS at the proxy (or ArvanCloud edge). ArvanCloud only proxies
80/443 — never expose `:3000`-style ports publicly.

## 6. Smoke tests

```sh
curl -s https://api.onito.ir/api/health        # {"status":"ok",...}
curl -sI https://new.onito.ir | head -1        # HTTP/2 200
curl -sI https://admin.onito.ir | head -1      # HTTP/2 200 or 307 (login redirect)
curl -sI https://publisher.onito.ir | head -1  # HTTP/2 200 or 307
```

## 7. Updating

```sh
git pull
docker compose up -d --build   # rebuilds changed images, restarts services (and migrates)
docker compose logs backend    # look for "database schema is up to date"
```

## Notes

- **Admin & publisher panels call the API same-origin**: the browser hits
  `/backend-api/*` on the panel's own domain, and the panel's Next.js server
  proxies it to `BACKEND_INTERNAL_URL` (default `http://backend:4000`) at
  **runtime**. No `NEXT_PUBLIC_API_URL` build arg is needed for the panels,
  no CORS is involved, and the panels keep working even if `api.onito.ir` is
  unreachable — only the backend container must be up.
- The storefront's `NEXT_PUBLIC_API_URL` (defaults to `https://api.onito.ir/api`)
  is still baked into its client bundle at build time — change it via
  `STOREFRONT_NEXT_PUBLIC_API_URL` in `.env` and rebuild if your API domain
  differs.
- The storefront's server-side `/api/*` proxies talk to the backend over the
  internal docker network (`BACKEND_URL=http://backend:4000`) — no public
  exposure needed for those calls.
- The backend enables `trustProxy`, so rate limiting buckets real client IPs
  correctly behind proxies.
- The `@onito/*` workspace packages ship raw TypeScript; the images are
  built to carry what each service needs at runtime — no registry or npm
  publish step is involved.
