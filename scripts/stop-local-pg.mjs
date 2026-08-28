/**
 * Stops the local PostgreSQL started by `npm run db:local:start`.
 * Kills postgres listening on the configured port, then the keep-alive script.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const PORT = process.env.LOCAL_PG_PORT || "15432";
const PID_FILE = path.join(projectRoot, ".local-pg.pid");

function taskkill(pid) {
  try {
    execSync(`taskkill /pid ${pid} /f /t`, { stdio: "ignore" });
    console.log(`[local-pg] killed pid ${pid}`);
  } catch {
    /* already gone */
  }
}

// Find whatever is listening on the port (postgres) via netstat.
try {
  const netstat = execSync(`netstat -ano -p tcp`, { encoding: "utf8" });
  for (const line of netstat.split(/\r?\n/)) {
    const m = line.match(
      new RegExp(`\\s+TCP\\s+.*:${PORT}\\s+.*LISTENING\\s+(\\d+)\\s*$`, "i")
    );
    if (m) taskkill(m[1]);
  }
} catch {
  /* netstat unavailable */
}

// Kill the keep-alive script too.
if (existsSync(PID_FILE)) {
  const pid = Number(readFileSync(PID_FILE, "utf8").trim());
  if (Number.isInteger(pid) && pid > 0) taskkill(pid);
  try {
    unlinkSync(PID_FILE);
  } catch {
    /* ignore */
  }
}

console.log(`[local-pg] stopped (port ${PORT})`);
