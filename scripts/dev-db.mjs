#!/usr/bin/env node
/**
 * LOCAL DEVELOPMENT DATABASE — a portable PostgreSQL that runs out of the repo.
 *
 * This machine (docs/PROJECT_STATUS.md §6) has **no Docker and no system
 * Postgres**, but the smoke tests need a real database. This script drives the
 * Postgres binaries that come with the `@embedded-postgres/windows-x64` dev
 * dependency through `pg_ctl`, so the server keeps running independently of the
 * shell that started it — no installer, no elevation, nothing outside the repo.
 *
 *   node scripts/dev-db.mjs            # initdb on first run, then start + create the DB
 *   node scripts/dev-db.mjs --stop     # stop the server
 *   node scripts/dev-db.mjs --status   # is it running?
 *   node scripts/dev-db.mjs --reset    # stop, then wipe .local-pgdata (ALL local data)
 *
 * Data lives in `.local-pgdata/` (gitignored) with `.local-pgdata/pg.log` as the
 * server log. Defaults: port 55432, role `postgres`, password `postgres`,
 * database `onito` — override with LOCAL_PG_PORT / LOCAL_PG_PASSWORD / LOCAL_PG_DB.
 * The URL it prints is exactly what `DATABASE_URL` in apps/backend/.env wants.
 *
 * The Postgres binaries are NOT a repo dependency — CI and non-Windows machines
 * must not download them. They live in `.local-pg-tool/` (gitignored) and are
 * installed on demand the first time this script runs; a copy already present in
 * the root `node_modules` is reused.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import pg from "pg";

const ROOT = path.resolve(import.meta.dirname, "..");
const PG_PACKAGE = "@embedded-postgres/windows-x64";
const NATIVE_BIN = path.join("native", "bin");
const TOOL_DIR = path.join(ROOT, ".local-pg-tool");

function resolveBinDir() {
  const candidates = [
    path.join(TOOL_DIR, "node_modules", ...PG_PACKAGE.split("/"), NATIVE_BIN),
    path.join(ROOT, "node_modules", ...PG_PACKAGE.split("/"), NATIVE_BIN),
  ];
  return candidates.find((dir) => existsSync(dir)) ?? candidates[0];
}

/** One-time (gitignored) download of the portable Postgres binaries. */
function installBinaries() {
  console.log("→ downloading portable PostgreSQL into .local-pg-tool/ (once)…");
  mkdirSync(TOOL_DIR, { recursive: true });
  // Run npm INSIDE the tool directory instead of passing `--prefix`: a prefix
  // path containing spaces gets mangled when npm is launched through a shell on
  // Windows (Git Bash). `cwd` is passed to the OS directly, so it stays intact.
  // (npm is `npm.cmd` there, which needs a shell; the args are constants.)
  writeFileSync(
    path.join(TOOL_DIR, "package.json"),
    `${JSON.stringify({ name: "onito-local-pg", private: true }, null, 2)}\n`,
    "utf8",
  );
  const result = spawnSync(
    process.platform === "win32" ? "npm.cmd" : "npm",
    ["install", "--no-audit", "--no-fund", PG_PACKAGE],
    {
      cwd: TOOL_DIR,
      encoding: "utf8",
      stdio: "inherit",
      shell: process.platform === "win32",
    },
  );
  if (result.status !== 0) {
    console.error(
      `✖ could not install ${PG_PACKAGE}${result.error ? `: ${result.error.message}` : ""}`,
    );
    process.exit(1);
  }
  BIN = resolveBinDir();
}

let BIN = resolveBinDir();
const DATA_DIR = path.join(ROOT, ".local-pgdata");
const LOG_FILE = path.join(DATA_DIR, "pg.log");

const PORT = Number(process.env.LOCAL_PG_PORT ?? 55432);
/**
 * Old Windows + aggressive antivirus can make the server refuse to map shared
 * memory for a CHILD process (`could not reserve shared memory region`, error
 * 487) and kill background workers with 0xC0000142 (DLL init failed). A smaller
 * buffer budget and no autovacuum keep this dev database stable; neither
 * setting changes what the API or the smoke tests see.
 */
const SERVER_FLAGS = [
  "-c",
  "shared_buffers=64MB",
  "-c",
  "max_connections=32",
  "-c",
  "autovacuum=off",
];
const USER = process.env.LOCAL_PG_USER ?? "postgres";
const PASSWORD = process.env.LOCAL_PG_PASSWORD ?? "postgres";
const DATABASE = process.env.LOCAL_PG_DB ?? "onito";

const exe = (name) => path.join(BIN, process.platform === "win32" ? `${name}.exe` : name);

/**
 * Postgres spawns a process per connection, and those children die instantly
 * (0xC0000142 — DLL init failed) when PATH holds an incompatible DLL directory.
 * On this machine Git Bash's `/usr/bin` is the classic offender: the server never
 * accepts a single connection while it is inherited. The server is therefore
 * always spawned with a minimal Windows PATH.
 */
function cleanEnv() {
  const win = process.env.SystemRoot ?? "C:\\Windows";
  return {
    ...process.env,
    PATH: [
      `${win}\\System32`,
      win,
      `${win}\\System32\\Wbem`,
      path.dirname(process.execPath),
    ].join(";"),
  };
}

function run(name, args, { allowFailure = false } = {}) {
  const result = spawnSync(exe(name), args, {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...cleanEnv(), PGPASSWORD: PASSWORD },
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  if (result.status !== 0 && !allowFailure) {
    console.error(`✖ ${name} failed (exit ${result.status}):\n${output}`);
    process.exit(1);
  }
  return { status: result.status, output };
}

const isInitialised = () => existsSync(path.join(DATA_DIR, "PG_VERSION"));

function initialise() {
  mkdirSync(DATA_DIR, { recursive: true });
  // The password file must live OUTSIDE the data directory that initdb creates
  // — a non-empty target directory makes initdb refuse to run.
  const pwFile = path.join(ROOT, ".local-pg.pwfile");
  writeFileSync(pwFile, PASSWORD, "utf8");
  console.log("→ initdb (first run only, ~20s)…");
  run("initdb", [
    "-D", DATA_DIR,
    "-U", USER,
    "-E", "UTF8",
    "--locale=C",
    "--auth-local=trust",
    "--auth-host=scram-sha-256",
    `--pwfile=${pwFile}`,
  ]);
  rmSync(pwFile, { force: true });
  console.log("✔ data directory created at .local-pgdata");
}

const url = `postgresql://${USER}:${PASSWORD}@127.0.0.1:${PORT}/${DATABASE}`;

async function isReady() {
  const client = new pg.Client({
    host: "127.0.0.1",
    port: PORT,
    user: USER,
    password: PASSWORD,
    database: "postgres",
    connectionTimeoutMillis: 1500,
  });
  try {
    await client.connect();
    await client.end();
    return true;
  } catch {
    await client.end().catch(() => {});
    return false;
  }
}

async function waitUntilReady(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isReady()) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

async function ensureDatabase() {
  const client = new pg.Client({
    host: "127.0.0.1",
    port: PORT,
    user: USER,
    password: PASSWORD,
    database: "postgres",
  });
  await client.connect();
  const existing = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [
    DATABASE,
  ]);
  if (existing.rowCount === 0) {
    await client.query(`CREATE DATABASE "${DATABASE}"`);
    console.log(`✔ database "${DATABASE}" created`);
  }
  await client.end();
}

async function start() {
  if (!existsSync(BIN)) {
    installBinaries();
    const installed = resolveBinDir();
    if (!existsSync(installed)) {
      console.error(`✖ ${PG_PACKAGE} did not provide ${NATIVE_BIN}`);
      process.exit(1);
    }
  }
  if (!isInitialised()) initialise();

  const status = run("pg_ctl", ["-D", DATA_DIR, "status"], { allowFailure: true });
  if (status.status === 0) {
    console.log(`✔ already running on port ${PORT}`);
    await ensureDatabase();
  } else {
    console.log(`→ starting PostgreSQL on port ${PORT} (log: .local-pgdata/pg.log)…`);
    run("pg_ctl", [
      "-D", DATA_DIR,
      "-l", LOG_FILE,
      "-o", [`-p ${PORT}`, "-c listen_addresses=127.0.0.1", ...SERVER_FLAGS].join(" "),
      "-w",
      "start",
    ]);
    if (!(await waitUntilReady())) {
      console.error("✖ server did not become ready — see .local-pgdata/pg.log");
      process.exit(1);
    }
    await ensureDatabase();
  }

  console.log(`\nDATABASE_URL="${url}"\n`);
  console.log("Next: npm run db:generate && (cd apps/backend && npx prisma migrate deploy)");
  console.log("      npm run db:seed && npm run db:seed:demo");
}

function stop() {
  if (!isInitialised()) {
    console.log("• no local data directory — nothing to stop");
    return;
  }
  const status = run("pg_ctl", ["-D", DATA_DIR, "status"], { allowFailure: true });
  if (status.status !== 0) {
    console.log("• not running");
    return;
  }
  run("pg_ctl", ["-D", DATA_DIR, "-m", "fast", "-w", "stop"]);
  console.log("✔ stopped");
}

function status() {
  const result = run("pg_ctl", ["-D", DATA_DIR, "status"], { allowFailure: true });
  console.log(result.output || (result.status === 0 ? "running" : "not running"));
  process.exitCode = result.status === 0 ? 0 : 1;
}

const command = process.argv[2] ?? "--start";

if (command === "--stop") {
  stop();
} else if (command === "--status") {
  status();
} else if (command === "--reset") {
  stop();
  rmSync(DATA_DIR, { recursive: true, force: true });
  console.log("✔ .local-pgdata removed");
} else if (command === "--start" || command === "start") {
  await start();
} else {
  console.error(`unknown flag: ${command} (use --start | --stop | --status | --reset)`);
  process.exit(1);
}
