export type LogLevel = "error" | "warn" | "info" | "http" | "debug";

export type AppName =
  | "backend"
  | "admin-panel"
  | "publisher-panel"
  | "storefront"
  | "monitor"
  | (string & {});

export interface LogRequestInfo {
  method?: string;
  url?: string;
  status?: number;
  durationMs?: number;
  ip?: string;
  userAgent?: string;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  app: AppName;
  level: LogLevel;
  message: string;
  code?: string;
  context?: string;
  stack?: string;
  req?: LogRequestInfo;
  meta?: Record<string, unknown>;
}

export interface LoggerOptions {
  app: AppName;
  context?: string;
  monitorUrl?: string;
  token?: string;
  enableConsole?: boolean;
  enableRemote?: boolean;
}

/** Upper bound on buffered entries so a dead monitor cannot leak memory. */
const MAX_BUFFERED_ENTRIES = 500;

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function safeSerialize(val: unknown): Record<string, unknown> | undefined {
  if (!val || typeof val !== "object") return undefined;
  try {
    return JSON.parse(
      JSON.stringify(val, (key, value) =>
        typeof value === "bigint" ? value.toString() : value
      )
    );
  } catch {
    return { serializedError: "Circular or unparseable object" };
  }
}

// Terminal ANSI color codes for Node.js console
const COLORS = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

export class Logger {
  private app: AppName;
  private context?: string;
  private customMonitorUrl?: string;
  private customToken?: string;
  private enableConsole: boolean;
  private enableRemote: boolean;
  private buffer: LogEntry[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private flushInFlight = false;
  private isBrowser: boolean;
  private lastFlushErrorLogTime = 0;

  constructor(options: LoggerOptions) {
    this.app = options.app;
    this.context = options.context;
    this.customMonitorUrl = options.monitorUrl;
    this.customToken = options.token;
    this.enableConsole = options.enableConsole ?? true;
    this.enableRemote = options.enableRemote ?? true;
    this.isBrowser =
      typeof globalThis !== "undefined" &&
      typeof (globalThis as unknown as { window?: unknown }).window !== "undefined";
  }

  public get monitorUrl(): string {
    if (this.customMonitorUrl && this.customMonitorUrl.trim()) {
      return this.customMonitorUrl.trim().replace(/\/+$/, "");
    }
    const envUrl = this.isBrowser
      ? (process.env.NEXT_PUBLIC_MONITOR_URL || "")
      : (process.env.MONITOR_URL || "");

    if (envUrl && envUrl.trim()) {
      return envUrl.trim().replace(/\/+$/, "");
    }

    // In production, fallback to public monitor domain rather than dead localhost
    if (process.env.NODE_ENV === "production") {
      return "https://monitor.onito.ir";
    }

    return "http://localhost:3003";
  }

  public get token(): string | undefined {
    if (this.customToken && this.customToken.trim()) {
      return this.customToken.trim();
    }
    const envToken = this.isBrowser
      ? (process.env.NEXT_PUBLIC_MONITOR_AUTH_TOKEN || process.env.NEXT_PUBLIC_MONITOR_TOKEN)
      : (process.env.MONITOR_AUTH_TOKEN || process.env.MONITOR_TOKEN);

    return envToken?.trim() || undefined;
  }

  public child(context: string): Logger {
    return new Logger({
      app: this.app,
      context: this.context ? `${this.context}:${context}` : context,
      monitorUrl: this.customMonitorUrl,
      token: this.customToken,
      enableConsole: this.enableConsole,
      enableRemote: this.enableRemote,
    });
  }

  public error(
    message: string | Error,
    stackOrMeta?: string | Record<string, unknown>,
    meta?: Record<string, unknown>
  ): void {
    let msg = "";
    let stack: string | undefined;
    let finalMeta = meta;

    if (message instanceof Error) {
      msg = message.message;
      stack = message.stack;
      if (typeof stackOrMeta === "object") {
        finalMeta = stackOrMeta;
      }
    } else {
      msg = String(message);
      if (typeof stackOrMeta === "string") {
        stack = stackOrMeta;
      } else if (typeof stackOrMeta === "object") {
        finalMeta = stackOrMeta;
      }
    }

    this.logEntry({
      id: generateId(),
      timestamp: new Date().toISOString(),
      app: this.app,
      level: "error",
      message: msg,
      context: this.context,
      stack,
      meta: safeSerialize(finalMeta),
    });
  }

  public warn(message: string, meta?: Record<string, unknown>): void {
    this.logEntry({
      id: generateId(),
      timestamp: new Date().toISOString(),
      app: this.app,
      level: "warn",
      message,
      context: this.context,
      meta: safeSerialize(meta),
    });
  }

  public info(message: string, meta?: Record<string, unknown>): void {
    this.logEntry({
      id: generateId(),
      timestamp: new Date().toISOString(),
      app: this.app,
      level: "info",
      message,
      context: this.context,
      meta: safeSerialize(meta),
    });
  }

  public http(
    message: string,
    req: LogRequestInfo,
    meta?: Record<string, unknown>
  ): void {
    this.logEntry({
      id: generateId(),
      timestamp: new Date().toISOString(),
      app: this.app,
      level: "http",
      message,
      context: this.context,
      req,
      meta: safeSerialize(meta),
    });
  }

  public debug(message: string, meta?: Record<string, unknown>): void {
    this.logEntry({
      id: generateId(),
      timestamp: new Date().toISOString(),
      app: this.app,
      level: "debug",
      message,
      context: this.context,
      meta: safeSerialize(meta),
    });
  }

  private logEntry(entry: LogEntry): void {
    if (this.enableConsole) {
      this.printToConsole(entry);
    }
    if (this.enableRemote) {
      this.enqueue(entry);
    }
  }

  private printToConsole(entry: LogEntry): void {
    if (this.isBrowser) {
      const badgeStyle = "background:#4f46e5;color:white;padding:2px 6px;border-radius:4px;font-weight:bold;";
      const levelStyle =
        entry.level === "error"
          ? "background:#ef4444;color:white;padding:2px 4px;border-radius:3px;"
          : entry.level === "warn"
          ? "background:#f59e0b;color:black;padding:2px 4px;border-radius:3px;"
          : "background:#3b82f6;color:white;padding:2px 4px;border-radius:3px;";

      // eslint-disable-next-line no-console
      console.log(
        `%c${entry.app}%c %c${entry.level.toUpperCase()}%c ${entry.context ? `[${entry.context}] ` : ""}${entry.message}`,
        badgeStyle,
        "",
        levelStyle,
        "",
        entry.meta ?? ""
      );
      if (entry.stack) {
        // eslint-disable-next-line no-console
        console.error(entry.stack);
      }
      return;
    }

    // Node.js ANSI Console Output
    const time = entry.timestamp.split("T")[1]?.slice(0, 8) ?? entry.timestamp;
    let lvlColor = COLORS.cyan;
    if (entry.level === "error") lvlColor = COLORS.red;
    else if (entry.level === "warn") lvlColor = COLORS.yellow;
    else if (entry.level === "http") lvlColor = COLORS.magenta;
    else if (entry.level === "debug") lvlColor = COLORS.gray;

    const ctx = entry.context ? `${COLORS.dim}[${entry.context}]${COLORS.reset} ` : "";
    const appBadge = `${COLORS.bold}[${entry.app}]${COLORS.reset}`;
    const levelBadge = `${lvlColor}${entry.level.toUpperCase().padEnd(5)}${COLORS.reset}`;

    // eslint-disable-next-line no-console
    console.log(`${COLORS.gray}${time}${COLORS.reset} ${appBadge} ${levelBadge} ${ctx}${entry.message}`);
    if (entry.stack) {
      // eslint-disable-next-line no-console
      console.error(`${COLORS.red}${entry.stack}${COLORS.reset}`);
    }
  }

  private enqueue(entry: LogEntry): void {
    this.buffer.push(entry);
    if (this.buffer.length > MAX_BUFFERED_ENTRIES) {
      this.buffer.splice(0, this.buffer.length - MAX_BUFFERED_ENTRIES);
    }

    // If an error occurred or buffer is large, flush immediately
    if (entry.level === "error" || this.buffer.length >= 10) {
      void this.flush();
      return;
    }

    // Otherwise debounce flush
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        void this.flush();
      }, 1500);
    }
  }

  /** Rate-limited (once a minute) remote-transport warning. */
  private warnOnce(message: string): void {
    const now = Date.now();
    if (now - this.lastFlushErrorLogTime <= 60000) return;
    this.lastFlushErrorLogTime = now;
    // eslint-disable-next-line no-console
    console.warn(`[onito-logger] ${message}`);
  }

  /**
   * Put a failed batch back at the head of the buffer and schedule a retry.
   *
   * The previous version cleared the buffer before the request and dropped the
   * batch on any failure, so a monitor that was briefly down — or, far more
   * commonly, a missing/mismatched MONITOR_AUTH_TOKEN (401) — emptied the
   * dashboard with no visible cause. Keeping the entries bounded means a
   * permanently unreachable monitor still cannot leak memory.
   */
  private requeue(batch: LogEntry[]): void {
    if (batch.length === 0) return;
    this.buffer = [...batch, ...this.buffer].slice(-MAX_BUFFERED_ENTRIES);
  }

  /** Retry a failed batch later without spinning on an unreachable monitor. */
  private scheduleRetry(): void {
    if (this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.flush();
    }, 30000);
  }

  public async flush(): Promise<void> {
    if (this.flushInFlight || this.buffer.length === 0) return;
    this.flushInFlight = true;
    const batch = [...this.buffer];
    this.buffer = [];

    const targetUrl = this.monitorUrl;
    const url = `${targetUrl}/api/logs`;
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const authToken = this.token;
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(batch),
        // Keep timeout short so background logger never hangs
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) {
        this.requeue(batch);
        if (res.status === 401 && !authToken) {
          this.warnOnce(
            `Monitor ${url} rejected the logs with 401 and no MONITOR_AUTH_TOKEN is set — ` +
              `set MONITOR_AUTH_TOKEN (same value as the monitor service) so logs are accepted.`
          );
        } else if (res.status === 401) {
          this.warnOnce(
            `Monitor ${url} rejected the logs with 401 — MONITOR_AUTH_TOKEN does not match the token of the monitor service.`
          );
        } else {
          this.warnOnce(`Remote monitor returned status ${res.status} at ${url}`);
        }
      }
    } catch (err: unknown) {
      this.requeue(batch);
      this.warnOnce(
        `Failed to send logs to ${targetUrl}: ${(err as Error)?.message || String(err)}`
      );
    } finally {
      this.flushInFlight = false;
      // Anything still buffered is a failed batch (or entries that arrived
      // while the request was in flight) — make sure another attempt happens.
      if (this.buffer.length > 0) this.scheduleRetry();
    }
  }
}

// Global logger instances
export const backendLogger = new Logger({ app: "backend" });
export const adminLogger = new Logger({ app: "admin-panel" });
export const publisherLogger = new Logger({ app: "publisher-panel" });
export const storeLogger = new Logger({ app: "storefront" });

export function createLogger(options: LoggerOptions): Logger {
  return new Logger(options);
}
