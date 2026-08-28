/**
 * Local PostgreSQL (no Docker) — boots the embedded Postgres binaries that
 * ship with `embedded-postgres` (devDependency) and keeps them alive.
 *
 *   npm run db:local:start   # first run initialises the data dir
 *   npm run db:local:stop    # stops postgres + this script
 *
 * Env overrides (defaults match apps/backend/.env):
 *   LOCAL_PG_DATA, LOCAL_PG_PORT=15432, LOCAL_PG_USER=onito,
 *   LOCAL_PG_PASSWORD=onito, LOCAL_PG_DATABASE=onito
 */
import EmbeddedPostgres from "embedded-postgres";
import { existsSync, writeFileSync, readFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

const DATA_DIR =
  process.env.LOCAL_PG_DATA || path.join(projectRoot, ".local-pgdata");
const PORT = Number(process.env.LOCAL_PG_PORT || 15432);
const USER = process.env.LOCAL_PG_USER || "onito";
const PASSWORD = process.env.LOCAL_PG_PASSWORD || "onito";
const DATABASE = process.env.LOCAL_PG_DATABASE || "onito";
const PID_FILE = path.join(projectRoot, ".local-pg.pid");

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  port: PORT,
  user: USER,
  password: PASSWORD,
  persistent: true,
  // Force UTF-8: initdb otherwise picks the OS ANSI codepage (e.g. WIN1256 on
  // a Persian Windows), which breaks Persian text over UTF-8 clients.
  initdbFlags: ["--encoding=UTF8"],
});

// initdb refuses to run over an existing cluster — initialise only once.
const isInitialised = existsSync(path.join(DATA_DIR, "PG_VERSION"));
if (!isInitialised) {
  console.log(`[local-pg] initialising data dir: ${DATA_DIR}`);
  await pg.initialise();
} else {
  console.log(`[local-pg] using existing cluster: ${DATA_DIR}`);
}

await pg.start();
console.log(`[local-pg] postgres listening on 127.0.0.1:${PORT}`);

// Create the app database if it does not exist yet.
try {
  const client = pg.getPgClient("postgres");
  await client.connect();
  const res = await client.query(
    "SELECT 1 FROM pg_database WHERE datname = $1",
    [DATABASE]
  );
  if (res.rowCount === 0) {
    await pg.createDatabase(DATABASE);
    console.log(`[local-pg] database "${DATABASE}" created`);
  } else {
    console.log(`[local-pg] database "${DATABASE}" already exists`);
  }
  await client.end();
} catch (err) {
  console.error("[local-pg] failed to ensure database:", err.message);
}

// Record our own pid so `stop` can kill us (and postgres) later.
writeFileSync(PID_FILE, String(process.pid));
console.log(`[local-pg] pid ${process.pid} written to ${PID_FILE}`);
console.log(
  `[local-pg] DATABASE_URL=postgresql://${USER}:${PASSWORD}@localhost:${PORT}/${DATABASE}`
);

// Graceful shutdown on Ctrl+C / SIGTERM.
async function shutdown() {
  try {
    await pg.stop();
  } catch {
    /* already stopped */
  }
  try {
    unlinkSync(PID_FILE);
  } catch {
    /* no pid file */
  }
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// Keep the process alive (postgres is a child of this script).
setInterval(() => {}, 1 << 30);
