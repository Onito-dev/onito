#!/usr/bin/env node
/**
 * Standalone SQL Dump Exporter: Local Postgres -> onito-export.sql
 *
 * Exports all data from the public schema in dependency order so it can be
 * imported into any production PostgreSQL database with zero fuss.
 *
 * Usage:
 *   node scripts/export-sql.mjs
 *   node scripts/export-sql.mjs --out=my-backup.sql
 *   SRC_URL="postgres://..." node scripts/export-sql.mjs
 */

import fs from "fs";
import path from "path";
import pg from "pg";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf("=");
    return i === -1 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)];
  })
);

const SRC_URL =
  process.env.SRC_URL ||
  process.env.DATABASE_URL ||
  "postgresql://onito:onito@localhost:15432/onito";

const OUT_FILE = args["out"] || "onito-export.sql";
const outPath = path.resolve(process.cwd(), OUT_FILE);

function clientFor(url) {
  const u = new URL(url);
  u.search = "";
  return new pg.Client({
    connectionString: u.toString(),
    ssl: url.includes("sslmode=require") ? { rejectUnauthorized: false } : false,
  });
}

function escapeSqlValue(col, val) {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "boolean") return val ? "TRUE" : "FALSE";
  if (typeof val === "number" || typeof val === "bigint") return String(val);

  if (col.udt_name === "jsonb" || col.udt_name === "json") {
    const str = typeof val === "string" ? val : JSON.stringify(val);
    return `'${str.replace(/'/g, "''")}'::jsonb`;
  }

  if (val instanceof Date) {
    return `'${val.toISOString()}'::timestamptz`;
  }

  const str = String(val);
  return `'${str.replace(/'/g, "''")}'`;
}

const client = clientFor(SRC_URL);
const q = async (sql, params = []) => (await client.query(sql, params)).rows;

async function main() {
  console.log(`Connecting to database: ${SRC_URL.replace(/:[^:@]+@/, ":***@")}...`);
  await client.connect();

  const tables = (
    await q(
      `select table_name
         from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'
          and table_name not like '_prisma_%'
        order by table_name`
    )
  ).map((r) => r.table_name);

  if (!tables.length) {
    console.error("No tables found in public schema.");
    process.exit(1);
  }

  // FK dependency topological sort
  const fks = await q(
    `select tc.table_name  AS tbl,
            ccu.table_name AS dep
       from information_schema.table_constraints tc
       join information_schema.constraint_column_usage ccu
         on ccu.constraint_name = tc.constraint_name
        and ccu.constraint_schema = tc.constraint_schema
      where tc.constraint_type = 'FOREIGN KEY'
        and tc.table_schema = 'public'
        and ccu.table_schema = 'public'
        and ccu.table_name <> tc.table_name`
  );

  const deps = new Map(tables.map((t) => [t, new Set()]));
  for (const fk of fks) {
    if (deps.has(fk.tbl) && deps.has(fk.dep)) deps.get(fk.tbl).add(fk.dep);
  }

  const ordered = [];
  const seen = new Set();
  const visit = (t, stack) => {
    if (seen.has(t)) return;
    if (stack.has(t)) return;
    stack.add(t);
    for (const d of deps.get(t)) visit(d, stack);
    stack.delete(t);
    seen.add(t);
    ordered.push(t);
  };
  for (const t of tables) visit(t, new Set());

  console.log(`Exporting ${ordered.length} tables to: ${outPath}`);

  const stream = fs.createWriteStream(outPath, { encoding: "utf8" });

  stream.write(`-- ═══════════════════════════════════════════════════════════════\n`);
  stream.write(`-- Onito Database Export Dump\n`);
  stream.write(`-- Generated at: ${new Date().toISOString()}\n`);
  stream.write(`-- ═══════════════════════════════════════════════════════════════\n\n`);
  stream.write(`BEGIN;\n\n`);
  stream.write(`-- Disable triggers and foreign key checks for fast bulk restore\n`);
  stream.write(`SET session_replication_role = 'replica';\n\n`);

  let grandTotal = 0;

  for (const table of ordered) {
    const cols = await q(
      `select column_name, data_type, udt_name
         from information_schema.columns
        where table_schema='public' and table_name=$1
        order by ordinal_position`,
      [table]
    );

    if (!cols.length) continue;

    const totalCount = Number((await q(`select count(*) n from "${table}"`))[0].n);
    if (totalCount === 0) {
      console.log(`- ${table}: 0 rows`);
      continue;
    }

    stream.write(`-- Table: ${table} (${totalCount} rows)\n`);
    const colNames = cols.map((c) => `"${c.column_name}"`).join(", ");

    const BATCH = 100;
    let tableRows = 0;

    for (let off = 0; off < totalCount; off += BATCH) {
      const rows = await q(`select * from "${table}" limit ${BATCH} offset ${off}`);
      if (!rows.length) break;

      const valueClauses = rows.map((r) => {
        const vals = cols.map((c) => escapeSqlValue(c, r[c.column_name]));
        return `  (${vals.join(", ")})`;
      });

      stream.write(
        `INSERT INTO "${table}" (${colNames}) VALUES\n${valueClauses.join(",\n")};\n`
      );
      tableRows += rows.length;
    }

    grandTotal += tableRows;
    console.log(`- ${table}: ${tableRows} rows exported`);
    stream.write(`\n`);
  }

  // Sequences alignment
  stream.write(`-- Re-align sequence values\n`);
  const seqs = await q(`select sequencename from pg_sequences where schemaname='public'`);
  for (const { sequencename } of seqs) {
    const m = sequencename.match(/^(.*)_id_seq$/);
    const table = m ? m[1] : null;
    if (table && ordered.includes(table)) {
      stream.write(
        `SELECT setval('"${sequencename}"', COALESCE((SELECT MAX("id") FROM "${table}"), 1));\n`
      );
    }
  }

  stream.write(`\n-- Re-enable normal trigger and foreign key checks\n`);
  stream.write(`SET session_replication_role = 'origin';\n\n`);
  stream.write(`COMMIT;\n`);

  await new Promise((resolve) => stream.end(resolve));

  const stats = fs.statSync(outPath);
  const sizeMb = (stats.size / (1024 * 1024)).toFixed(2);
  console.log(`\n✅ Export finished successfully!`);
  console.log(`   Total rows exported: ${grandTotal}`);
  console.log(`   File: ${outPath} (${sizeMb} MB)`);

  await client.end();
}

main().catch(async (err) => {
  console.error("Export error:", err);
  try {
    await client.end();
  } catch {}
  process.exit(1);
});
