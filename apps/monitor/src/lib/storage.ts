import fs from "node:fs";
import path from "node:path";
import type { LogEntry, LogLevel, AppName } from "@onito/logger";

export interface LogStats {
  total: number;
  error: number;
  warn: number;
  info: number;
  http: number;
  debug: number;
}

export interface AppStats {
  app: string;
  count: number;
  errors: number;
  warns: number;
  lastAt: string | null;
}

function countLevel(stats: LogStats, level: LogLevel): void {
  if (level === "error") stats.error++;
  else if (level === "warn") stats.warn++;
  else if (level === "info") stats.info++;
  else if (level === "http") stats.http++;
  else if (level === "debug") stats.debug++;
}

const LOG_LEVELS = new Set<LogLevel>(["error", "warn", "info", "http", "debug"]);

function fallbackId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Keep only well-formed entries: the push endpoint accepts traffic from every
 * service (and anything else holding the token), and a single entry with a
 * missing timestamp would poison the newest-first sort with NaN.
 */
function normalizeEntry(raw: unknown): LogEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Partial<LogEntry>;
  if (typeof entry.message !== "string" || !entry.message.trim()) return null;

  const level =
    typeof entry.level === "string" && LOG_LEVELS.has(entry.level as LogLevel)
      ? (entry.level as LogLevel)
      : "info";
  const timestamp =
    typeof entry.timestamp === "string" && !Number.isNaN(Date.parse(entry.timestamp))
      ? entry.timestamp
      : new Date().toISOString();

  return {
    ...entry,
    id: typeof entry.id === "string" && entry.id ? entry.id : fallbackId(),
    timestamp,
    app: typeof entry.app === "string" && entry.app ? entry.app : "unknown",
    level,
    message: entry.message,
  };
}

const MAX_MEMORY_LOGS = 5000;
const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

const DATA_DIR = path.resolve(process.cwd(), "data");
const LOG_FILE = path.join(DATA_DIR, "logs.jsonl");

class LogStorage {
  private memoryBuffer: LogEntry[] = [];
  private isInitialized = false;

  private ensureDataDir(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
    } catch {
      // Ignore if cannot create directory
    }
  }

  public init(): void {
    if (this.isInitialized) return;
    this.isInitialized = true;
    this.ensureDataDir();

    // Load recent entries from file into memory on startup
    try {
      if (fs.existsSync(LOG_FILE)) {
        const content = fs.readFileSync(LOG_FILE, "utf-8");
        const lines = content.trim().split("\n").filter(Boolean);
        const recentLines = lines.slice(-MAX_MEMORY_LOGS);
        for (const line of recentLines) {
          try {
            const entry = JSON.parse(line) as LogEntry;
            this.memoryBuffer.push(entry);
          } catch {
            // Ignore corrupted line
          }
        }
      }
    } catch {
      // File read error
    }
  }

  /** Returns how many entries were accepted/rejected, for the push response. */
  public add(entries: LogEntry | LogEntry[] | unknown[]): { accepted: number; rejected: number } {
    this.init();
    const list = Array.isArray(entries) ? entries : [entries];
    if (list.length === 0) return { accepted: 0, rejected: 0 };

    const accepted: LogEntry[] = [];
    for (const raw of list) {
      const entry = normalizeEntry(raw);
      if (!entry) continue;
      accepted.push(entry);
      this.memoryBuffer.push(entry);
      if (this.memoryBuffer.length > MAX_MEMORY_LOGS) {
        this.memoryBuffer.shift();
      }
    }
    if (accepted.length === 0) return { accepted: 0, rejected: list.length };

    // Persist to file
    try {
      this.ensureDataDir();
      // Check file size for rotation
      if (fs.existsSync(LOG_FILE)) {
        const stat = fs.statSync(LOG_FILE);
        if (stat.size > MAX_FILE_SIZE_BYTES) {
          const oldFile = path.join(DATA_DIR, `logs-${Date.now()}.jsonl.bak`);
          fs.renameSync(LOG_FILE, oldFile);
        }
      }

      const serialized = accepted.map((e) => JSON.stringify(e)).join("\n") + "\n";
      fs.appendFileSync(LOG_FILE, serialized, "utf-8");
    } catch {
      // Storage write error ignored
    }

    return { accepted: accepted.length, rejected: list.length - accepted.length };
  }

  public query(options: {
    app?: string;
    level?: string;
    search?: string;
    page?: number;
    limit?: number;
    sinceMinutes?: number;
  }): {
    logs: LogEntry[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    stats: LogStats;
    /** Per-app receipt inventory — makes a silent sender obvious. */
    apps: AppStats[];
    windowMinutes: number;
  } {
    this.init();
    const { app, level, search, page = 1, limit = 50, sinceMinutes } = options;

    // A "health rate" over all history is meaningless (one error last month
    // would colour today), so stats are reported for a rolling window.
    const windowMinutes = sinceMinutes && sinceMinutes > 0 ? sinceMinutes : 0;
    const windowStart = windowMinutes ? Date.now() - windowMinutes * 60000 : 0;
    const inWindow = windowStart
      ? this.memoryBuffer.filter((l) => new Date(l.timestamp).getTime() >= windowStart)
      : this.memoryBuffer;

    const stats = {
      total: inWindow.length,
      error: 0,
      warn: 0,
      info: 0,
      http: 0,
      debug: 0,
    };
    for (const log of inWindow) countLevel(stats, log.level);

    const apps = this.appInventory();

    let filtered = [...this.memoryBuffer];
    if (windowStart) {
      filtered = filtered.filter((l) => new Date(l.timestamp).getTime() >= windowStart);
    }

    if (app && app !== "all") {
      filtered = filtered.filter((l) => l.app === app);
    }

    if (level && level !== "all") {
      filtered = filtered.filter((l) => l.level === level.toLowerCase());
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter((l) => {
        return (
          l.message?.toLowerCase().includes(q) ||
          l.code?.toLowerCase().includes(q) ||
          l.context?.toLowerCase().includes(q) ||
          l.stack?.toLowerCase().includes(q) ||
          l.req?.url?.toLowerCase().includes(q) ||
          l.req?.method?.toLowerCase().includes(q) ||
          JSON.stringify(l.meta ?? "").toLowerCase().includes(q)
        );
      });
    }

    // Sort descending (newest first)
    filtered.sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.max(1, Math.min(page, totalPages));
    const startIndex = (safePage - 1) * limit;
    const logs = filtered.slice(startIndex, startIndex + limit);

    return {
      logs,
      total,
      page: safePage,
      limit,
      totalPages,
      stats,
      apps,
      windowMinutes,
    };
  }

  /** Count + newest timestamp per app, newest activity first. */
  public appInventory(): AppStats[] {
    this.init();
    const byApp = new Map<string, AppStats>();
    for (const log of this.memoryBuffer) {
      const entry = byApp.get(log.app) ?? {
        app: log.app,
        count: 0,
        errors: 0,
        warns: 0,
        lastAt: null,
      };
      entry.count++;
      if (log.level === "error") entry.errors++;
      else if (log.level === "warn") entry.warns++;
      if (!entry.lastAt || log.timestamp > entry.lastAt) entry.lastAt = log.timestamp;
      byApp.set(log.app, entry);
    }
    return [...byApp.values()].sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? ""));
  }

  public clear(): void {
    this.memoryBuffer = [];
    try {
      if (fs.existsSync(LOG_FILE)) {
        fs.writeFileSync(LOG_FILE, "", "utf-8");
      }
    } catch {
      // Ignore
    }
  }
}

export const logStorage = new LogStorage();
