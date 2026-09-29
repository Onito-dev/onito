# Onito — Docker Compose Deployment

Five containers on one host, built from the repo's Dockerfiles:

| Service | Port | Public URL |
|---|---|---|
| `storefront` | 3000 | `https://new.onito.ir` |
| `backend` | 4000 | `https://api.onito.ir` |
| `admin` | 3001 | `https://admin.onito.ir` |
| `publisher` | 3002 | `https://publisher.onito.ir` |
| `monitor` | 3003 | internal only (`/api/*` is token-protected) |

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
docker compose ps          # all five should show "healthy"
docker compose logs -f backend   # watch the API come up
```

## 4. Database migrations

The backend container applies pending migrations itself: `docker/backend-entrypoint.sh`
runs `npx prisma migrate deploy` before `node dist/main.js`. It retries while the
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

### A migration is recorded as failed (Prisma P3009)

A database that was built with `prisma db push` meets the migration history for
the first time on its next deploy, and that is where it breaks: `onito_init`
re-creates tables that already exist, the migration fails halfway, and every later
boot dies with **error P3009** — `prisma migrate deploy` refuses to apply anything
while a failed migration sits in `_prisma_migrations`. The API never starts, the
container never becomes healthy, Coolify rolls it back, and the log just repeats
`Error: P3009` ten times (the stale backend stays deployed the whole time).

The entrypoint repairs that instead of retrying into the ground. On P3009 it reads
the failed migration's name, and `prisma/recover-failed-migration.mjs` compares the
objects that migration defines (parsed out of its own `migration.sql`) with what the
database actually contains:

| Objects found in the database | Action | Reasoning |
|---|---|---|
| all of them | `migrate resolve --applied <name>` | the schema is already there, so the migration is baselined |
| none of them | `migrate resolve --rolled-back <name>` | nothing landed, so the next `migrate deploy` applies it for real |
| some of them | stop and print the commands below | a half-applied schema is not a guess this script is willing to make |

Every repair is followed by another `migrate deploy`, so several unbaselined
migrations clear themselves within one boot (`MIGRATE_MAX_RECOVERY_ROUNDS`, default
6). The decision is logged in full — the missing objects, the present ones and
Prisma's own error text for the failed attempt — so the deploy log explains itself
instead of repeating `Error: P3009`.

To resolve a failed migration by hand instead, run one of these against the same
`DATABASE_URL` (a one-off container of the backend image works):

```sh
npx prisma migrate resolve --applied 20260826132618_onito_init       # objects already exist
npx prisma migrate resolve --rolled-back 20260826132618_onito_init   # nothing was created
```

Then redeploy and look for `database schema is up to date` in
`docker compose logs backend`.

Knobs: `MIGRATE_RECOVERY=off` disables the automatic repairs (the deploy then stops
with the commands above and leaves `_prisma_migrations` untouched),
`MIGRATE_MAX_ATTEMPTS` (default 6, 5s apart) covers a database that is still
starting, and `MIGRATE_MAX_RECOVERY_ROUNDS` (default 6) caps the repairs. The
backend `HEALTHCHECK` allows 60s of startup before its first probe because
migrations run before the API listens — keep that start period comfortably above
`MIGRATE_MAX_ATTEMPTS` × 5s, or a slow database fails the rollout while migrations
are still running.

Coolify rolls back whenever the container is not healthy, so this budget is what
decides whether a stuck migration fails the deploy quickly (good) or gets rolled
back mid-repair (bad). Its build-time `NODE_ENV=development` warning is unrelated:
our Dockerfiles set `NODE_ENV` per stage, and the trimmed `deps` stages are the
only reason the five images build as fast as they do.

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

## 8. Persistent data (volumes)

Two directories live outside the image and must outlive the container,
otherwise a redeploy silently destroys them:

| What | Container path | Compose volume |
| --- | --- | --- |
| Product images uploaded from the panels | `/app/apps/backend/uploads` (`UPLOAD_DIR`) | `backend-uploads` |
| Monitor logs / health history | `/app/apps/monitor/data` | `monitor-data` |

`docker-compose.yaml` declares both, so a compose deploy needs nothing extra.
Symptoms when the volume is missing: pictures uploaded before a rebuild become
broken images (the files only ever existed in the container's writable layer),
and the monitor dashboard starts empty.

Check what is actually mounted:

```sh
docker inspect --format '{{range .Mounts}}{{.Name}} -> {{.Destination}}{{"\n"}}{{end}}' $(docker compose ps -q backend)
```

**On Coolify it depends on how the services are deployed:**

- **As one "Docker Compose" resource** (this repo's `docker-compose.yaml`):
  both volumes are created and kept across deploys. Coolify prefixes their
  names with the application UUID, so they do not show up as plain
  `backend-uploads` in `docker volume ls`. Only a redeploy that deletes volumes
  wipes them.
- **As separate Applications** (one per service, each built from its own
  Dockerfile): the compose file is *not* used, so add the mount in each app
  under **Configuration → Persistent Storage → Add → Volume Mount** (no source
  path, so Docker manages the location): backend → name `backend-uploads`,
  destination `/app/apps/backend/uploads`; monitor → name `monitor-data`,
  destination `/app/apps/monitor/data`.

### Bind-mounting the uploads to a host directory instead

If you prefer the files to live at a known path on the server (`/var/lib/onito/uploads`
etc.) so you can look at, `rsync` or back them up directly, replace the named
volume with a bind mount. In Coolify that is **Persistent Storage → Add →
Directory Mount** (Coolify creates the directory) or **Volume Mount with a
Source Path** (you point at an existing directory); for compose use
`/var/lib/onito/uploads:/app/apps/backend/uploads`.

Two differences from a named volume:

- **You own the permissions.** Docker never rewrites the owner of a bind mount,
  and the backend runs as the non-root `nestjs` user, so the host directory must
  be writable by that UID (inside Alpine images this is usually 100, but confirm
  with `docker exec <backend-container> id nestjs`):

  ```sh
  sudo install -d -o 100 -g 101 /var/lib/onito/uploads
  ```

- **`docker volume prune` / `down -v` can no longer touch the pictures** — the
  directory is just a directory on the host, which is the main reason to choose
  this over a named volume.

Migrate what already exists before switching, because mounting a directory
hides whatever is in the container's writable layer:

```sh
docker cp <backend-container>:/app/apps/backend/uploads/. /tmp/uploads-backup/
sudo cp -a /tmp/uploads-backup/. /var/lib/onito/uploads/
sudo chown -R 100:101 /var/lib/onito/uploads   # the same UID/GID from `id nestjs`
```

Either way — volume or bind mount — the data still lives on that one server, so
schedule a backup that leaves it (Coolify can archive storage mounts; a nightly
`tar` of the directory next to the database dump also works).

Both images create their directory with the container user's ownership
(`nestjs` / `nextjs`), because Docker creates a named volume's mount point as
root while the services deliberately run as non-root. (This is what matters for
named volumes; a bind mount keeps the host directory's own owner instead — see
above.) If you point `UPLOAD_DIR`
(or the monitor's data dir) somewhere else, create that path in the image too —
a path without the `mkdir`/`chown` fails with a permission error instead of
storing anything.

Uploaded images are served from `GET /api/v1/uploads/<file>`; set
`UPLOAD_PUBLIC_BASE_URL` when the panels and the API answer on different hosts,
otherwise the host each upload arrived on is baked into the stored URL.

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

### Build performance

Every Dockerfile is a three-stage build (`deps` → `build` → `runtime`) and only
runs as much of the workspace as its own service needs:

- **Trimmed `deps` stage.** npm workspaces install exactly the workspaces whose
  `package.json` is present in the image, so each Next.js image installs its own
  app plus its `@onito/*` deps only — ~114–118 packages instead of all ~438
  (the backend stays ~434, because its tree is dominated by the Nest/Prisma
  tooling that every workspace pull-in would not change). Naming all services
  in every `deps` stage meant five full-monorepo installs per deploy. If a
  service starts importing another workspace package, add that workspace's
  `package.json` to its `deps` stage too, or the image will install without it.
- **BuildKit cache mounts.** `npm ci` mounts `/root/.npm` and the Next.js builds
  mount `.next/cache`, so repeat deploys reuse downloaded tarballs and compiled
  pages. This needs BuildKit (Docker's default builder since v23; Coolify uses
  it). Without BuildKit the `--mount=type=cache` lines must be removed.
- **Standalone output.** The Next.js services ship `.next/standalone`, so only
  traced files land in the runtime image; `public/` is copied explicitly because
  standalone output excludes it.
- **Non-root runtime.** The backend runs as `nestjs`, the panels as `nextjs`.
  `/app/apps/backend/uploads` and `/app/apps/monitor/data` are created with the
  service user's ownership in the image, so the `backend-uploads` and
  `monitor-data` named volumes (which Docker creates as root) stay writable —
  see [Persistent data](#8-persistent-data-volumes).
- **Healthchecks.** Every service defines one, so `docker compose ps` shows
  `healthy` instead of a black box; the backend checks `/api/health`, the
  Next.js services check `/`.
