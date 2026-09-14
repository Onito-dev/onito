import fs from "node:fs";
import path from "node:path";
import type { LogEntry, LogLevel, AppName } from "@onito/logger";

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

  public add(entries: LogEntry | LogEntry[]): void {
    this.init();
    const list = Array.isArray(entries) ? entries : [entries];
    if (list.length === 0) return;

    for (const entry of list) {
      this.memoryBuffer.push(entry);
      if (this.memoryBuffer.length > MAX_MEMORY_LOGS) {
        this.memoryBuffer.shift();
      }
    }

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

      const serialized = list.map((e) => JSON.stringify(e)).join("\n") + "\n";
      fs.appendFileSync(LOG_FILE, serialized, "utf-8");
    } catch {
      // Storage write error ignored
    }
  }

  public query(options: {
    app?: string;
    level?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): {
    logs: LogEntry[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    stats: {
      total: number;
      error: number;
      warn: number;
      info: number;
      http: number;
      debug: number;
    };
  } {
    this.init();
    const { app, level, search, page = 1, limit = 50 } = options;

    const stats = {
      total: this.memoryBuffer.length,
      error: 0,
      warn: 0,
      info: 0,
      http: 0,
      debug: 0,
    };

    for (const log of this.memoryBuffer) {
      if (log.level === "error") stats.error++;
      else if (log.level === "warn") stats.warn++;
      else if (log.level === "info") stats.info++;
      else if (log.level === "http") stats.http++;
      else if (log.level === "debug") stats.debug++;
    }

    let filtered = [...this.memoryBuffer];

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
    };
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
