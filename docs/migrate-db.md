# Onito — Database Migration Guide (Aiven → Coolify Postgres)

Move the production data from the Aiven cloud Postgres to the Postgres
container you created with Coolify on the same server as the app stack.

## Overview

| | Source | Target |
|---|---|---|
| Engine | Aiven Postgres **18.6** (`defaultdb`) | Coolify Postgres (same host as the app containers) |
| Size today | ~11 MB, 51 tables | will receive all rows + aligned sequences |

The app itself never changes: only the `DATABASE_URL` in the stack's `.env`
switches from Aiven to the local Coolify Postgres.

## How it works

`scripts/migrate-db.mjs` (committed in this repo) copies **data only**, using
Node + the `pg` library — no `pg_dump`/`pg_restore` binaries needed, so it can
run from anywhere (laptop, server, inside the backend container):

- discovers all public-schema tables on the source,
- sorts them by FK dependencies,
- copies every row in batches (BigInt money columns and JSONB payloads are
  supported),
- skips trigger execution during load (`session_replication_role = replica`),
- re-aligns every sequence afterwards so new inserts don't collide,
- refuses to touch a non-empty target unless `TRUNCATE_TARGET=1` is set.

The target **schema must already exist** — run `prisma migrate deploy`
against the target first (step 2 below).

## Steps

### 1. Create the database on the Coolify Postgres

In Coolify, open your Postgres resource and (via its terminal or a DB client)
create an empty database, e.g. `onito`:

```sql
CREATE DATABASE onito;
```

Note the connection details Coolify generated: **username, password, internal
hostname** (the database/container name on the `coolify` network) and port
(default 5432).

### 2. Create the schema on the target

From the server (or any machine), point Prisma at the target once:

```sh
DATABASE_URL="postgres://USER:PASS@<pg-name>:5432/onito" \
  docker compose exec -T -e DATABASE_URL backend npx prisma migrate deploy
```

(or run `npx prisma migrate deploy` from `apps/backend` on any machine that
can reach the target).

### 3. Run the migration

The Aiven password lives in `apps/backend/.env` locally; keep it off the
command line the same way on the server:

```sh
export SRC_URL='postgres://avnadmin:PASSWORD@pg-b5fa672-armangamemaker-b699.b.aivencloud.com:13350/defaultdb?sslmode=require'
export DST_URL='postgres://USER:PASS@<pg-name>:5432/onito'

node scripts/migrate-db.mjs
```

Expected tail of a successful run:

```
- payment_installments: 24/24 rows
sequences aligned: N
DONE. <total> rows copied
```

To copy only some tables: `node scripts/migrate-db.mjs --tables=users,products`
To wipe a non-empty target first: `TRUNCATE_TARGET=1 node scripts/migrate-db.mjs`

> **Where to run it:** Aiven is reachable from anywhere. The Coolify Postgres
> usually is **not** (internal docker network only). Either give it a public
> domain in Coolify temporarily, or run the script **on the server** in a
> one-off node container attached to the coolify network:
>
> ```sh
> docker run --rm --network coolify -v "$PWD":/w -w /w \
>   -e SRC_URL -e DST_URL node:22-alpine \
>   sh -c "npm i pg --no-save >/dev/null && node scripts/migrate-db.mjs"
> ```
>
> (`$PWD` must be the repo root so `scripts/migrate-db.mjs` exists; `<pg-name>`
> then resolves inside the network.)

### 4. Switch the app over

Edit the stack `.env` next to `docker-compose.yaml`:

```sh
DATABASE_URL="postgres://USER:PASS@<pg-name>:5432/onito"
```

`<pg-name>` is the internal Coolify-network hostname — prefer it over a
public URL (no TLS hop, no exposed port).

### 5. Restart the backend and verify

```sh
docker compose up -d backend        # restarts only the backend with the new URL
docker compose logs -f backend      # should connect cleanly, no errors
curl -s https://api.onito.ir/api/health
```

Then log into the storefront/panels and confirm real data shows up
(products, orders, installments).

### 6. Keep Aiven as a cold backup (recommended)

Do **not** delete the Aiven service immediately. Leave it for a week or two
as a snapshot of last resort; the migration script is idempotent (with
`TRUNCATE_TARGET=1`), so you can re-run it any time.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `self-signed certificate in certificate chain` toward Aiven | The script already passes `rejectUnauthorized:false`; if you use another client, add the Aiven CA cert or that flag |
| `target is not empty (users:9, ...)` | Target has old rows — add `TRUNCATE_TARGET=1` (double-check you're pointing at the right DB) |
| `relation "X" does not exist` on target | Schema missing — re-run step 2 |
| `date/time field value out of range` or encoding errors | Rare; re-run the single table: `--tables=X` after truncating it |
| Backend starts but tables look empty | You migrated into a different database than `DATABASE_URL` points at — compare host/db names |
| Aiven `too_many_connections` (limit 20) | Stop the Aiven-pointing backend before migrating: `docker compose stop backend` |

## Data check (before/after)

Quick row-count parity check:

```sh
node -e "
const {Client}=require('pg');
(async()=>{
 for (const [name,url] of [['SRC',process.env.SRC_URL],['DST',process.env.DST_URL]]) {
  const c=new Client({connectionString:url,ssl:{rejectUnauthorized:false}});
  await c.connect();
  const t=await c.query(\"select count(*) n from information_schema.tables where table_schema='public'\");
  const o=await c.query('select count(*) n from orders');
  const u=await c.query('select count(*) n from users');
  console.log(name,'tables='+t.rows[0].n,'orders='+o.rows[0].n,'users='+u.rows[0].n);
  await c.end();
 }
})();
"
```

Both sides must print identical numbers.
