#!/usr/bin/env node
/**
 * Decides how to clear a Prisma "P3009: failed migration" state.
 *
 * `prisma migrate deploy` refuses to apply anything once a migration is recorded
 * as failed in `_prisma_migrations` (error P3009), and it stays that way forever:
 * every later deploy exits with the same error. That is exactly what happens when
 * the database was built with `prisma db push` and then meets the migration
 * history for the first time — `onito_init` re-creates tables that already exist,
 * fails, and blocks the five migrations behind it.
 *
 * Clearing the state means answering one question per failed migration:
 *   --rolled-back  nothing of the migration exists, so `migrate deploy` can re-run it
 *   --applied      everything the migration creates already exists, so baseline it
 * Guessing wrong is expensive (a baseline on a half-applied migration leaves a
 * broken schema), so this script answers from evidence instead: it reads the
 * objects the migration defines out of its own migration.sql and asks Postgres
 * which of them are actually there.
 *
 * Usage:
 *   node prisma/recover-failed-migration.mjs <migration_name> [--parse-only]
 *
 * stdout: key=value lines (`decision=` is the one docker/backend-entrypoint.sh reads)
 * stderr: the reasoning, including Prisma's own recorded error for the failure
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

const log = (message) => process.stderr.write(`${message}\n`);
const emit = (line) => process.stdout.write(`${line}\n`);

/**
 * The statement shapes Prisma writes into migration.sql, kept in the order the
 * checks run so the report reads the same way the migration does.
 */
export const STATEMENT_PATTERNS = [
  { kind: "table", re: /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"([^"]+)"/i },
  { kind: "enum", re: /^CREATE\s+TYPE\s+"([^"]+)"\s+AS\s+ENUM/i },
  { kind: "index", re: /^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?"([^"]+)"/i },
  { kind: "column", re: /^ALTER\s+TABLE\s+"([^"]+)"\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"([^"]+)"/i },
  { kind: "constraint", re: /^ALTER\s+TABLE\s+"([^"]+)"\s+ADD\s+CONSTRAINT\s+"([^"]+)"/i },
];

/** Reads the migration SQL into the objects it is expected to create. */
export function parseMigration(sql) {
  const objects = [];
  const unparsed = [];

  // Prisma comments every statement block with `-- CreateTable`-style headers,
  // and .gitattributes can leave those lines CRLF, so normalize and strip
  // comments before looking for statement shapes.
  const strippedSql = sql.replace(/\r\n?/g, "\n").replace(/--[^\n]*/g, "");

  for (const rawStatement of strippedSql.split(";")) {
    const statement = rawStatement.replace(/\s+/g, " ").trim();
    if (!statement) continue;

    const match = STATEMENT_PATTERNS.map((pattern) => ({ pattern, match: pattern.re.exec(statement) })).find(
      (candidate) => candidate.match,
    );

    if (!match) {
      // DROPs and anything else exotic: existence cannot be inverted reliably,
      // so the caller is told the migration needs a human instead of a guess.
      unparsed.push(statement.slice(0, 70));
      continue;
    }

    const [, first, second] = match.match;
    const kind = match.pattern.kind;

    if (kind === "column") objects.push({ kind, name: `${first}.${second}`, table: first, column: second });
    // A constraint is looked up by its own name, not by the table that carries it.
    else if (kind === "constraint") objects.push({ kind, name: second });
    else objects.push({ kind, name: first });
  }

  return { objects, unparsed };
}

/** Tables and indexes are both relations, so one lookup covers both. */
export async function presentRelations(prisma, names) {
  if (names.length === 0) return new Set();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT n AS name, to_regclass('public.' || quote_ident(n)) IS NOT NULL AS present
       FROM jsonb_array_elements_text($1::jsonb) AS n`,
    JSON.stringify(names),
  );
  return new Set(rows.filter((row) => row.present).map((row) => row.name));
}

export async function presentEnums(prisma, names) {
  if (names.length === 0) return new Set();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT n AS name, EXISTS (
         SELECT 1 FROM pg_type t
         JOIN pg_namespace ns ON ns.oid = t.typnamespace
         WHERE ns.nspname = 'public' AND t.typname = n AND t.typtype = 'e'
       ) AS present
       FROM jsonb_array_elements_text($1::jsonb) AS n`,
    JSON.stringify(names),
  );
  return new Set(rows.filter((row) => row.present).map((row) => row.name));
}

export async function presentColumns(prisma, pairs) {
  if (pairs.length === 0) return new Set();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT x.tbl, x.col, EXISTS (
         SELECT 1 FROM information_schema.columns c
         WHERE c.table_schema = 'public' AND c.table_name = x.tbl AND c.column_name = x.col
       ) AS present
       FROM jsonb_to_recordset($1::jsonb) AS x(tbl text, col text)`,
    JSON.stringify(pairs),
  );
  return new Set(rows.filter((row) => row.present).map((row) => `${row.tbl}.${row.col}`));
}

export async function presentConstraints(prisma, names) {
  if (names.length === 0) return new Set();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT n AS name, EXISTS (
         SELECT 1 FROM pg_constraint c
         WHERE c.connamespace = 'public'::regnamespace AND c.conname = n
       ) AS present
       FROM jsonb_array_elements_text($1::jsonb) AS n`,
    JSON.stringify(names),
  );
  return new Set(rows.filter((row) => row.present).map((row) => row.name));
}

/**
 * The verdict for one failed migration:
 *   applied     - every object exists, baseline it
 *   rolled-back - none exists, safe to re-apply
 *   partial     - some exist (or the SQL was not understood), so stop and ask a human
 */
export function decide(objects, unparsed, missing) {
  const presentCount = objects.length - missing.length;
  if (objects.length === 0 || unparsed.length > 0) return "unknown";
  if (missing.length === 0) return "applied";
  if (presentCount === 0) return "rolled-back";
  return "partial";
}

/** The objects of `objects` that the database does not have yet. */
export async function findMissing(prisma, objects) {
  const namesOf = (kind) => objects.filter((object) => object.kind === kind).map((object) => object.name);

  const [relations, enums, columns, constraints] = await Promise.all([
    presentRelations(prisma, [...namesOf("table"), ...namesOf("index")]),
    presentEnums(prisma, namesOf("enum")),
    presentColumns(prisma, objects.filter((o) => o.kind === "column").map((o) => ({ tbl: o.table, col: o.column }))),
    presentConstraints(prisma, namesOf("constraint")),
  ]);

  const present = new Set([...relations, ...enums, ...columns, ...constraints]);
  return objects.filter((object) => !present.has(object.name));
}

/** Prisma's own error text for the failed attempt, when the table is readable. */
export async function readFailureLog(prisma, migrationName) {
  try {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT started_at, logs FROM public._prisma_migrations
        WHERE migration_name = $1 AND finished_at IS NULL AND rolled_back_at IS NULL
        ORDER BY started_at DESC LIMIT 1`,
      migrationName,
    );
    const row = rows[0];
    if (!row) return null;
    const logs = (row.logs || "").trim();
    return { startedAt: String(row.started_at), logs: logs.length > 800 ? `${logs.slice(0, 800)}...` : logs };
  } catch (error) {
    log(`[recover] could not read _prisma_migrations: ${String(error.message).split("\n")[0]}`);
    return null;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const parseOnly = args.includes("--parse-only");
  const migrationName = args.find((arg) => !arg.startsWith("--"));

  if (!migrationName) {
    log("usage: node prisma/recover-failed-migration.mjs <migration_name> [--parse-only]");
    process.exit(1);
  }

  const migrationFile = path.join(MIGRATIONS_DIR, migrationName, "migration.sql");
  if (!existsSync(migrationFile)) {
    log(`[recover] ${migrationFile} is not in this image - cannot reason about ${migrationName}`);
    emit(`migration=${migrationName}`);
    emit("objects=0");
    emit("unparsed=0");
    emit("decision=unknown");
    return;
  }

  const { objects, unparsed } = parseMigration(readFileSync(migrationFile, "utf8"));
  log(`[recover] ${migrationName} defines ${objects.length} objects in this image`);

  if (parseOnly) {
    for (const object of objects.slice(0, 10)) log(`  ${object.kind}: ${object.name}`);
    if (objects.length > 10) log(`  ... and ${objects.length - 10} more`);
    for (const statement of unparsed) log(`  unparsed: ${statement}`);
    emit(`migration=${migrationName}`);
    emit(`objects=${objects.length}`);
    emit(`unparsed=${unparsed.length}`);
    emit("decision=parse-only");
    return;
  }

  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();

  let missing = [];
  try {
    missing = await findMissing(prisma, objects);
  } catch (error) {
    log(`[recover] could not inspect the database: ${String(error.message).split("\n")[0]}`);
    emit(`migration=${migrationName}`);
    emit(`objects=${objects.length}`);
    emit(`unparsed=${unparsed.length}`);
    emit("decision=unknown");
    await prisma.$disconnect();
    return;
  }

  const failure = await readFailureLog(prisma, migrationName);
  await prisma.$disconnect();

  if (failure) {
    log(`[recover] the failed attempt started at ${failure.startedAt}${failure.logs ? ` and said:\n${failure.logs}` : ""}`);
  }

  const presentCount = objects.length - missing.length;
  const decision = decide(objects, unparsed, missing);

  emit(`migration=${migrationName}`);
  emit(`objects=${objects.length}`);
  emit(`present=${presentCount}`);
  emit(`missing=${missing.length}`);
  emit(`unparsed=${unparsed.length}`);
  emit(`missing_objects=${missing.slice(0, 8).map((object) => `${object.kind}:${object.name}`).join(",")}`);
  emit(`decision=${decision}`);
}

// Run only when invoked as a script: the file is imported by its own tests too.
const invokedAsScript = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  const resolve = (value) => (process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value));
  return resolve(entry) === resolve(fileURLToPath(import.meta.url));
})();

if (invokedAsScript) {
  await main();
}
