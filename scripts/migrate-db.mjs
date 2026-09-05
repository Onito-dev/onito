#!/usr/bin/env node
/**
 * One-shot data migration: source Postgres -> target Postgres.
 *
 * Works anywhere Node runs (no pg_dump/pg_restore binaries needed): reads the
 * full contents of every public-schema table from the SOURCE and re-inserts
 * them into the TARGET inside one transaction per table. Sequences are aligned
 * afterwards so new inserts don't collide with migrated ids.
 *
 * Usage:
 *   SRC_URL="postgres://..." DST_URL="postgres://..." node scripts/migrate-db.mjs
 *   SRC_URL=... DST_URL=... node scripts/migrate-db.mjs --tables=users,products
 *
 * Env:
 *   SRC_URL          required — the database to copy FROM (e.g. Aiven)
 *   DST_URL          required — the database to copy INTO (e.g. Coolify Postgres)
 *   TRUNCATE_TARGET  optional — "1" wipes target public tables first (default: refuses non-empty tables)
 *   TABLES           optional — comma-separated subset (default: every public table)
 *
 * Notes:
 * - Rows go in dependency order (FK topological sort); triggers are disabled
 *   during the load and re-enabled at the end.
 * - Money (BIGINT tomans) and binary columns are supported; JSONB comes over
 *   as objects and is re-serialized by pg automatically.
 * - The target schema must already exist: run `prisma migrate deploy` against
 *   the target first, or let the backend container do it once.
 */

import pg from "pg";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf("=");
    return i === -1 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)];
  }),
);

/**
 * Build a pg Client config from a URL. The URL may carry `?sslmode=require`
 * (Aiven style), but pg's connection-string parser overrides any `ssl` object
 * we pass — and pg treats sslmode=require as full verification, which fails
 * against Aiven's chain from off-host. So: strip ssl params from the URL and
 * set SSL explicitly (encrypted, chain not verified) for both sides.
 */
function clientFor(url) {
  const u = new URL(url);
  u.search = ""; // drop sslmode / ssl params
  return new pg.Client({
    connectionString: u.toString(),
    ssl: { rejectUnauthorized: false },
  });
}

/**
 * pg serializes plain JS arrays as Postgres ARRAY literals (`{a,b}`), which
 * jsonb columns reject ("invalid input syntax for type json"). JSONB columns
 * need a JSON *string*. Round-trip every non-null object/array value through
 * JSON.stringify before insert — that is valid for jsonb and json alike.
 */
function prepareRow(cols, row) {
  const out = {};
  for (const c of cols) {
    const v = row[c.column_name];
    out[c.column_name] =
      c.udt_name === "jsonb" || c.udt_name === "json"
        ? v === null || v === undefined
          ? null
          : typeof v === "string"
            ? v
            : JSON.stringify(v)
        : v;
  }
  return out;
}

const SRC = process.env.SRC_URL;
const DST = process.env.DST_URL;
if (!SRC || !DST) {
  console.error("SRC_URL and DST_URL are required.");
  process.exit(1);
}
const TRUNCATE = process.env.TRUNCATE_TARGET === "1" || args["truncate"] === true;
const ONLY = args["tables"]
  ? String(args["tables"]).split(",").map((s) => s.trim()).filter(Boolean)
  : null;

const src = clientFor(SRC);
const dst = clientFor(DST);

const q = async (client, sql, params = []) => (await client.query(sql, params)).rows;

async function main() {
  await src.connect();
  await dst.connect();
  console.log("connected to source and target");

  // ── discover source tables (base tables only, public schema) ──────────────
  const tables = (
    await q(
      src,
      `select table_name
         from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'
        order by table_name`,
    )
  )
    .map((r) => r.table_name)
    .filter((t) => !ONLY || ONLY.includes(t));

  if (!tables.length) {
    console.error("no tables matched on source");
    process.exit(1);
  }
  console.log(`source tables (${tables.length}):`, tables.join(", "));

  // ── topological sort by FK dependencies ────────────────────────────────────
  const fks = await q(
    src,
    `select tc.table_name  AS tbl,
            ccu.table_name AS dep
       from information_schema.table_constraints tc
       join information_schema.constraint_column_usage ccu
         on ccu.constraint_name = tc.constraint_name
        and ccu.constraint_schema = tc.constraint_schema
      where tc.constraint_type = 'FOREIGN KEY'
        and tc.table_schema = 'public'
        and ccu.table_schema = 'public'
        and ccu.table_name <> tc.table_name`,
  );
  const deps = new Map(tables.map((t) => [t, new Set()]));
  for (const fk of fks) {
    if (deps.has(fk.tbl) && deps.has(fk.dep)) deps.get(fk.tbl).add(fk.dep);
  }
  const ordered = [];
  const seen = new Set();
  const visit = (t, stack) => {
    if (seen.has(t)) return;
    if (stack.has(t)) return; // circular FK: fine, order only matters for plain parents
    stack.add(t);
    for (const d of deps.get(t)) visit(d, stack);
    stack.delete(t);
    seen.add(t);
    ordered.push(t);
  };
  for (const t of tables) visit(t, new Set());
  console.log("copy order:", ordered.join(" -> "));

  // ── FK and trigger handling on the target ─────────────────────────────────
  const allTarget = (
    await q(
      dst,
      `select table_name from information_schema.tables
        where table_schema='public' and table_type='BASE TABLE'`,
    )
  ).map((r) => r.table_name);

  const targetCounts = {};
  for (const t of allTarget) {
    targetCounts[t] = Number(
      (await q(dst, `select count(*) n from "${t}"`))[0].n,
    );
  }
  const nonEmpty = Object.entries(targetCounts).filter(([, n]) => n > 0);

  if (TRUNCATE) {
    const list = allTarget.length ? allTarget.join('", "') : "";
    if (list) {
      await dst.query(
        `truncate table "${list}" restart identity cascade`,
      );
      console.log(`target truncated (${allTarget.length} tables)`);
    }
  } else if (nonEmpty.length) {
    console.error(
      `target is not empty (${nonEmpty
        .map(([t, n]) => `${t}:${n}`)
        .join(", ")}). Re-run with TRUNCATE_TARGET=1 to wipe it first.`,
    );
    process.exit(1);
  }

  // Speed/safety: defer FK checks during load, disable triggers.
  await dst.query(`set session_replication_role = replica`);

  let grandTotal = 0;
  const failed = [];

  for (const table of ordered) {
    const cols = await q(
      src,
      `select column_name, data_type, udt_name
         from information_schema.columns
        where table_schema='public' and table_name=$1
        order by ordinal_position`,
      [table],
    );
    if (!cols.length) {
      console.log(`- ${table}: skipped (no columns on source?)`);
      continue;
    }
    // Copy only columns that exist on BOTH sides (schema drift safety).
    const dstCols = await q(
      dst,
      `select column_name from information_schema.columns
        where table_schema='public' and table_name=$1`,
      [table],
    );
    const dstSet = new Set(dstCols.map((r) => r.column_name));
    const useCols = cols.filter((c) => dstSet.has(c.column_name));
    if (!useCols.length) {
      failed.push({ table, error: "table missing on target (schema not migrated?)" });
      console.error(`- ${table}: FAILED — table does not exist on the target; run prisma migrate deploy against it first`);
      continue;
    }

    const colList = useCols.map((c) => `"${c.column_name}"`).join(", ");
    const totalRows = Number(
      (await q(src, `select count(*) n from "${table}"`))[0].n,
    );

    if (totalRows === 0) {
      console.log(`- ${table}: 0 rows`);
      continue;
    }

    const BATCH = 200;
    let copied = 0;
    await dst.query("begin");
    try {
      for (let off = 0; off < totalRows; off += BATCH) {
        // No ORDER BY: row order inside a table is irrelevant here because
        // FK/trigger enforcement is disabled during the load.
        const rows = await q(
          src,
          `select ${colList} from "${table}" limit ${BATCH} offset ${off}`,
        );
        if (!rows.length) break;
        for (const raw of rows) {
          const row = prepareRow(useCols, raw);
          const vals = useCols.map((c) => row[c.column_name]);
          const ph = vals.map((_, i) => `$${i + 1}`).join(", ");
          await dst.query(
            `insert into "${table}" (${colList}) values (${ph})`,
            vals,
          );
        }
        copied += rows.length;
      }
      await dst.query("commit");
      grandTotal += copied;
      console.log(
        `- ${table}: ${copied}/${totalRows} rows`,
      );
    } catch (e) {
      await dst.query("rollback");
      failed.push({ table, error: e.message });
      console.error(`- ${table}: FAILED — ${e.message}`);
    }
  }

  // ── re-align sequences (so future inserts don't reuse migrated ids) ───────
  const seqs = await q(
    dst,
    `select sequencename from pg_sequences where schemaname='public'`,
  );
  for (const { sequencename } of seqs) {
    // Standard Prisma naming: <table>_<pkeycol>_seq
    const m = sequencename.match(/^(.*)_id_seq$/);
    let table = m ? m[1] : null;
    if (!table || !allTarget.includes(table)) {
      // try prefix match for odd names
      table =
        allTarget.find((t) => sequencename.startsWith(`${t}_`)) || null;
    }
    if (!table) continue;
    const pkCol = (
      await q(
        dst,
        `select column_name from information_schema.columns
          where table_schema='public' and table_name=$1 and column_name='id'`,
        [table],
      )
    ).length
      ? "id"
      : null;
    if (!pkCol) continue;
    try {
      await dst.query(
        `select setval('"${sequencename}"', coalesce((select max("${pkCol}") from "${table}"), 1))`,
      );
    } catch {
      /* non-integer or absent: ignore */
    }
  }
  console.log(`sequences aligned: ${seqs.length}`);

  // Back to normal trigger/FK enforcement.
  await dst.query(`set session_replication_role = DEFAULT`);

  // ── summary ────────────────────────────────────────────────────────────────
  console.log("");
  console.log(
    `DONE. ${grandTotal} rows copied${
      failed.length ? `, ${failed.length} table(s) FAILED: ${failed.map((f) => f.table).join(", ")}` : ""
    }`,
  );
  if (failed.length) process.exit(2);
  await src.end();
  await dst.end();
}

main().catch(async (e) => {
  console.error("migration failed:", e.message);
  try { await src.end(); } catch {}
  try { await dst.end(); } catch {}
  process.exit(1);
});
