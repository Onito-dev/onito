import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { OTP_LENGTH } from "@onito/shared-types";
import { isRequestAuthorized, getExpectedToken } from "@/lib/auth";
import { logStorage } from "@/lib/storage";
import type { AppStats } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Live status of every deployed service.
 *
 * The log stream alone cannot answer "is the site up?" — it is silent while a
 * service is healthy, so this route probes each service directly. The backend
 * is asked twice: `/api/health` for liveness and `/api/health/monitor` (token
 * protected) for the database round-trip, uptime and memory, which is what
 * actually explains a service that serves the site but cannot read data.
 */
export interface ServiceStatus {
  id: string;
  name: string;
  target: string;
  category: "app" | "infra";
  status: "up" | "degraded" | "down" | "unconfigured";
  latencyMs: number;
  message: string;
  details?: Record<string, unknown>;
  recommendation?: string;
  checkedAt: string;
}

interface ProbeResult {
  status: number | null;
  latencyMs: number;
  body: unknown;
  error: string | null;
}

async function probe(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<ProbeResult> {
  const { timeoutMs = 6000, ...rest } = init;
  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      ...rest,
      headers: { "User-Agent": "Onito-Monitor/1.1", ...(rest.headers ?? {}) },
      redirect: rest.redirect ?? "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await res.json().catch(() => null);
    return { status: res.status, latencyMs: Date.now() - startedAt, body, error: null };
  } catch (err) {
    return {
      status: null,
      latencyMs: Date.now() - startedAt,
      body: null,
      error: (err as Error).message,
    };
  }
}

function trimUrl(raw: string | undefined, fallback: string): string {
  return (raw || fallback).trim().replace(/\/+$/, "");
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function humanError(err: string | null): string {
  if (!err) return "بدون پاسخ";
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(err)) return "دامنه پیدا نشد (DNS)";
  if (/ECONNREFUSED/i.test(err)) return "اتصال رد شد (سرویس بالا نیست)";
  if (/timeout|aborted/i.test(err)) return "مهلت اتصال به پایان رسید";
  return err;
}

export async function GET(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json(
      { success: false, error: "دسترسی غیرمجاز. لطفاً توکن مانیتورینگ را ارائه دهید." },
      { status: 401 }
    );
  }

  const checkedAt = new Date().toISOString();
  const services: ServiceStatus[] = [];
  const push = (item: Omit<ServiceStatus, "checkedAt">) => services.push({ ...item, checkedAt });

  // ── Backend (public domain) + database ──────────────────────────────
  const backendBase = trimUrl(process.env.BACKEND_URL || process.env.PUBLIC_API_URL, "https://api.onito.ir")
    .replace(/\/api$/, "");
  const backendHealthUrl = `${backendBase}/api/health`;
  const monitorToken = getExpectedToken();

  const liveness = await probe(backendHealthUrl);
  if (liveness.status === 200) {
    push({
      id: "backend",
      name: `بکند (${hostOf(backendBase)})`,
      target: backendHealthUrl,
      category: "app",
      status: "up",
      latencyMs: liveness.latencyMs,
      message: "سرویس پاسخ زنده میدهد (liveness).",
      details: (liveness.body as Record<string, unknown>) ?? undefined,
    });
  } else if (liveness.status === 502) {
    push({
      id: "backend",
      name: `بکند (${hostOf(backendBase)})`,
      target: backendHealthUrl,
      category: "app",
      status: "down",
      latencyMs: liveness.latencyMs,
      message: "خطای ۵۰۲ Bad Gateway — وبسرور به کانتینر بکند نمیرسد.",
      recommendation:
        "در Coolify مقدار Ports Exposes سرویس بکند باید 4000 باشد (پیشفرض ۳۰۰۰ باعث ۵۰۲ میشود) و کانتینر نباید در حال کرش باشد.",
      details: { status: liveness.status },
    });
  } else {
    push({
      id: "backend",
      name: `بکند (${hostOf(backendBase)})`,
      target: backendHealthUrl,
      category: "app",
      status: "down",
      latencyMs: liveness.latencyMs,
      message: liveness.status ? `کد وضعیت نامعتبر: ${liveness.status}` : `عدم پاسخگویی: ${humanError(liveness.error)}`,
      recommendation: "پراکسی دامنه (Traefik/ArvanCloud) و روشن بودن کانتینر بکند را بررسی کنید.",
      details: { status: liveness.status, error: liveness.error },
    });
  }

  // ── Backend deep health (database round-trip) ───────────────────────
  const deepUrl = `${backendBase}/api/health/monitor`;
  const deep = await probe(deepUrl, {
    headers: monitorToken ? { Authorization: `Bearer ${monitorToken}` } : {},
  });
  const deepBody = (deep.body ?? {}) as {
    status?: string;
    database?: { status?: string; latencyMs?: number; error?: string | null };
    uptimeSeconds?: number;
    memory?: { rssMb?: number; heapUsedMb?: number };
    auth?: { otpLength?: number; otpPattern?: string };
  };

  if (deep.status === 200) {
    const dbOk = deepBody.database?.status === "ok";
    // Version drift detector: a backend still enforcing the old fixed-length
    // OTP rule answers «درخواست نامعتبر است» to every real code, so the
    // storefront must not be newer than the API it talks to.
    const deployedOtpLength = deepBody.auth?.otpLength;
    const otpDrift = deployedOtpLength !== undefined && deployedOtpLength !== OTP_LENGTH;

    push({
      id: "database",
      name: "دیتابیس (از دید بکند)",
      target: deepUrl,
      category: "infra",
      status: !dbOk ? "down" : otpDrift ? "degraded" : "up",
      latencyMs: deepBody.database?.latencyMs ?? deep.latencyMs,
      message: !dbOk
        ? `دیتابیس در دسترس نیست: ${deepBody.database?.error ?? "خطای نامشخص"}`
        : otpDrift
        ? `دیتابیس سالم است، اما این نسخه از بکند کد ${deployedOtpLength.toLocaleString("fa-IR")} رقمی می‌خواهد در حالی که پیامک ${OTP_LENGTH.toLocaleString("fa-IR")} رقمی است.`
        : `اتصال دیتابیس سالم است (${deepBody.database?.latencyMs ?? "-"}ms).`,
      recommendation: !dbOk
        ? "رشته DATABASE_URL سرویس بکند و بالا بودن کانتینر Postgres را بررسی کنید؛ سپس prisma migrate deploy را اجرا کنید."
        : otpDrift
        ? "نسخه دپلوی‌شده بکند قدیمی است و هر ثبت‌نام/ورود را با «درخواست نامعتبر است» رد می‌کند؛ سرویس بکند را با آخرین کد دپلوی کنید."
        : undefined,
      details: {
        uptimeSeconds: deepBody.uptimeSeconds,
        memory: deepBody.memory,
        expectedOtpLength: OTP_LENGTH,
        deployedOtpLength: deployedOtpLength ?? "نامشخص",
        deployedOtpPattern: deepBody.auth?.otpPattern ?? "نامشخص",
      },
    });
  } else if (deep.status === 401) {
    push({
      id: "database",
      name: "دیتابیس (از دید بکند)",
      target: deepUrl,
      category: "infra",
      status: "degraded",
      latencyMs: deep.latencyMs,
      message: monitorToken
        ? "بکند توکن مانیتور را قبول نکرد؛ عمق سلامت دیتابیس قابل خواندن نیست."
        : "توکن مانیتور در این سرویس تنظیم نشده است؛ عمق سلامت دیتابیس قابل خواندن نیست.",
      recommendation:
        "مقدار MONITOR_AUTH_TOKEN را روی سرویس بکند هم برابر با سرویس مانیتور تنظیم کنید تا پایش دیتابیس فعال شود.",
      details: { status: deep.status },
    });
  } else if (deep.status === 404) {
    push({
      id: "database",
      name: "دیتابیس (از دید بکند)",
      target: deepUrl,
      category: "infra",
      status: "degraded",
      latencyMs: deep.latencyMs,
      message: "نسخه دپلوی‌شده بکند endpoint بررسی سلامت عمیق را ندارد.",
      recommendation:
        "سرویس بکند را با آخرین کد دپلوی کنید (GET /api/health/monitor) تا وضعیت دیتابیس، آپ‌تایم و حافظه در این صفحه دیده شود.",
      details: { status: deep.status },
    });
  } else {
    push({
      id: "database",
      name: "دیتابیس (از دید بکند)",
      target: deepUrl,
      category: "infra",
      status: "degraded",
      latencyMs: deep.latencyMs,
      message: deep.status
        ? `پاسخ غیرمنتظره از بررسی عمیق بکند (${deep.status}).`
        : `بررسی عمیق انجام نشد: ${humanError(deep.error)}`,
      recommendation: "پس از رفع مشکل بکند، مجدداً بررسی کنید.",
      details: { status: deep.status, error: deep.error },
    });
  }

  // ── OTP gateway (customer login depends on it) ──────────────────────
  const gatewayBase = trimUrl(process.env.OTP_GATEWAY_URL, "");
  if (!gatewayBase) {
    push({
      id: "otp-gateway",
      name: "گیتوی پیامک/OTP",
      target: "OTP_GATEWAY_URL",
      category: "infra",
      status: "unconfigured",
      latencyMs: 0,
      message: "متغیر OTP_GATEWAY_URL روی سرویس مانیتور تنظیم نشده است.",
      recommendation:
        "برای پایش سرویس پیامک، OTP_GATEWAY_URL را روی سرویس مانیتور تنظیم کنید (مثلاً https://sms.dipy.ir).",
    });
  } else {
    const gwUrl = `${gatewayBase}/health`;
    const gw = await probe(gwUrl);
    const gwBody = (gw.body ?? {}) as {
      status?: string;
      checks?: Record<string, unknown>;
      provider_count?: number;
    };
    const checks = gwBody.checks ?? {};
    const checksDown = Object.entries(checks)
      .filter(([, value]) => value === false || value === "down")
      .map(([key]) => key);

    if (gw.status === 200 && gwBody.status === "ok") {
      push({
        id: "otp-gateway",
        name: `گیتوی پیامک/OTP (${hostOf(gatewayBase)})`,
        target: gwUrl,
        category: "infra",
        status: checksDown.length ? "degraded" : "up",
        latencyMs: gw.latencyMs,
        message: checksDown.length
          ? `گیتوی پاسخ میدهد اما این بخشها ناسالماند: ${checksDown.join(", ")}`
          : "گیتوی پیامک، دیتابیس و کش آن سالم هستند.",
        recommendation: checksDown.length
          ? "وضعیت Redis/دیتابیس و ارائهدهنده پیامک را در پنل گیتوی بررسی کنید؛ ورود مشتریان به OTP وابسته است."
          : undefined,
        details: { ...checks, providerCount: gwBody.provider_count, status: gw.status },
      });
    } else {
      push({
        id: "otp-gateway",
        name: `گیتوی پیامک/OTP (${hostOf(gatewayBase)})`,
        target: gwUrl,
        category: "infra",
        status: "down",
        latencyMs: gw.latencyMs,
        message: gw.status
          ? `گیتوی کد وضعیت ${gw.status} برگرداند.`
          : `گیتوی در دسترس نیست: ${humanError(gw.error)}`,
        recommendation:
          "ورود مشتریان کاملاً وابسته به این سرویس است؛ در صورت قطعی هیچ کد تاییدی ارسال نمیشود.",
        details: { status: gw.status, error: gw.error },
      });
    }
  }

  // ── Panels + storefront ─────────────────────────────────────────────
  const webServices: Array<{ id: string; name: string; env?: string; fallback: string }> = [
    { id: "admin-panel", name: "پنل ادمین", env: process.env.PANEL_URL, fallback: "https://panel.onito.ir" },
    { id: "publisher-panel", name: "پنل ناشران", env: process.env.PUBLISHER_URL, fallback: "https://publisher.onito.ir" },
    { id: "storefront", name: "فروشگاه", env: process.env.STOREFRONT_URL, fallback: "https://new.onito.ir" },
  ];

  for (const service of webServices) {
    const url = trimUrl(service.env, service.fallback);
    const res = await probe(url, { timeoutMs: 5000 });
    // A panel redirects to /login, and Next.js answers with 200/307/308.
    const ok = res.status !== null && res.status < 400;
    push({
      id: service.id,
      name: `${service.name} (${hostOf(url)})`,
      target: url,
      category: "app",
      status: ok ? "up" : "down",
      latencyMs: res.latencyMs,
      message: ok
        ? `سرویس پاسخ میدهد (وضعیت ${res.status}).`
        : res.status
          ? `کد وضعیت غیرمنتظره: ${res.status}`
          : `عدم پاسخگویی: ${humanError(res.error)}`,
      recommendation: ok ? undefined : "لاگ سرویس مربوطه در Coolify را بررسی کنید (build یا کرش).",
      details: { status: res.status, error: res.error },
    });
  }

  // ── Monitor itself ──────────────────────────────────────────────────
  const dataFile = path.resolve(process.cwd(), "data", "logs.jsonl");
  let logFileBytes: number | null = null;
  try {
    logFileBytes = fs.existsSync(dataFile) ? fs.statSync(dataFile).size : 0;
  } catch {
    logFileBytes = null;
  }
  const inventory = logStorage.appInventory();
  const memory = process.memoryUsage();
  push({
    id: "monitor",
    name: "سرویس مانیتورینگ",
    target: `/api/services`,
    category: "infra",
    status: "up",
    latencyMs: 0,
    message: `در حال پاسخدهی؛ ${inventory.reduce((sum, a) => sum + a.count, 0)} لاگ در حافظه.`,
    details: {
      uptimeSeconds: Math.floor(process.uptime()),
      rssMb: Math.round(memory.rss / 1048576),
      heapUsedMb: Math.round(memory.heapUsed / 1048576),
      logFileBytes,
      bufferedLogs: inventory.reduce((sum, a) => sum + a.count, 0),
      tokenConfigured: Boolean(getExpectedToken()),
    },
  });

  return NextResponse.json({
    timestamp: checkedAt,
    services,
    logs: {
      apps: inventory,
      totalBuffered: inventory.reduce((sum, a) => sum + a.count, 0),
      lastLogAt: inventory[0]?.lastAt ?? null,
    } satisfies { apps: AppStats[]; totalBuffered: number; lastLogAt: string | null },
  });
}
