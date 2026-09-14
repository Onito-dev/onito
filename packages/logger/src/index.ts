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
  private monitorUrl: string;
  private token?: string;
  private enableConsole: boolean;
  private enableRemote: boolean;
  private buffer: LogEntry[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private isBrowser: boolean;

  constructor(options: LoggerOptions) {
    this.app = options.app;
    this.context = options.context;
    this.enableConsole = options.enableConsole ?? true;
    this.enableRemote = options.enableRemote ?? true;
    this.isBrowser =
      typeof globalThis !== "undefined" &&
      typeof (globalThis as unknown as { window?: unknown }).window !== "undefined";

    const defaultUrl = this.isBrowser
      ? (process.env.NEXT_PUBLIC_MONITOR_URL || "http://localhost:3003")
      : (process.env.MONITOR_URL || "http://localhost:3003");

    const defaultToken = this.isBrowser
      ? (process.env.NEXT_PUBLIC_MONITOR_AUTH_TOKEN || process.env.NEXT_PUBLIC_MONITOR_TOKEN)
      : (process.env.MONITOR_AUTH_TOKEN || process.env.MONITOR_TOKEN);

    this.monitorUrl = (options.monitorUrl || defaultUrl).replace(/\/+$/, "");
    this.token = options.token || defaultToken;
  }

  public child(context: string): Logger {
    return new Logger({
      app: this.app,
      context: this.context ? `${this.context}:${context}` : context,
      monitorUrl: this.monitorUrl,
      token: this.token,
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

  public async flush(): Promise<void> {
    if (this.buffer.length === 0) return;
    const batch = [...this.buffer];
    this.buffer = [];

    try {
      const url = `${this.monitorUrl}/api/logs`;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (this.token) {
        headers.Authorization = `Bearer ${this.token}`;
      }
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(batch),
        // Keep timeout short so background logger never hangs
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) {
        // Ignore server error response; don't break main app
      }
    } catch {
      // Monitor app is offline or unreachable; silently drop without crashing caller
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
