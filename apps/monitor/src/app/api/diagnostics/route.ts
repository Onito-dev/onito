import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isRequestAuthorized } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface DiagnosticItem {
  id: string;
  name: string;
  target: string;
  status: "success" | "warning" | "error" | "info";
  latencyMs: number;
  message: string;
  details?: Record<string, unknown>;
  recommendation?: string;
}

export async function POST(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json(
      { success: false, error: "دسترسی غیرمجاز. لطفاً ابتدا وارد سامانه مانیتورینگ شوید." },
      { status: 401 }
    );
  }

  const results: DiagnosticItem[] = [];

  // Environment URLs
  const rawBackendUrl = (
    process.env.BACKEND_URL ||
    process.env.PUBLIC_API_URL ||
    "https://api.onito.ir"
  ).trim().replace(/\/+$/, "");
  const baseBackend = rawBackendUrl.endsWith("/api") ? rawBackendUrl.slice(0, -4) : rawBackendUrl;

  const panelUrl = (process.env.PANEL_URL || "https://panel.onito.ir").trim().replace(/\/+$/, "");
  const publisherUrl = (process.env.PUBLISHER_URL || "https://publisher.onito.ir").trim().replace(/\/+$/, "");
  const storefrontUrl = (process.env.STOREFRONT_URL || "https://new.onito.ir").trim().replace(/\/+$/, "");

  // 1. Check Public API (api.onito.ir)
  const healthApiUrl = `${baseBackend}/api/health`;
  const startApi = Date.now();
  try {
    const res = await fetch(healthApiUrl, {
      method: "GET",
      headers: { "User-Agent": "Onito-Monitor/1.0" },
      signal: AbortSignal.timeout(6000),
    });
    const latency = Date.now() - startApi;
    const is502 = res.status === 502;

    if (res.ok) {
      const data = await res.json().catch(() => null);
      results.push({
        id: "public-api",
        name: `بررسی دامنه بکند (${new URL(baseBackend).hostname})`,
        target: healthApiUrl,
        status: "success",
        latencyMs: latency,
        message: `پاسخ دریافت شد (${res.status} OK)`,
        details: { response: data },
      });
    } else if (is502) {
      results.push({
        id: "public-api",
        name: `بررسی دامنه بکند (${new URL(baseBackend).hostname})`,
        target: healthApiUrl,
        status: "error",
        latencyMs: latency,
        message: `خطای ۵۰۲ (Bad Gateway): ارتباط وب‌سرور/ابر آروان با پورت کانتینر بکند برقرار نشد.`,
        recommendation:
          "علت در Coolify: ۱) در تنظیمات سرویس Backend در کولایفای فیلد Ports Exposes حتماً باید روی 4000 ست شده باشد (پورت پیش‌فرض ۳۰۰۰ است و باعث ۵۰۲ می‌شود). ۲) بررسی کنید لاگ‌های کانتینر Backend در حال کرش نباشد. ۳) پورت و آی‌پی سرور در رکورد DNS ابر آروان را بررسی فرمایید.",
        details: { status: res.status, statusText: res.statusText },
      });
    } else {
      results.push({
        id: "public-api",
        name: `بررسی دامنه بکند (${new URL(baseBackend).hostname})`,
        target: healthApiUrl,
        status: "warning",
        latencyMs: latency,
        message: `کد وضعیت نامعتبر دریافت شد: ${res.status}`,
        recommendation: "پیکربندی دامنه و پراکسی Traefik/Coolify را بررسی فرمایید.",
        details: { status: res.status },
      });
    }
  } catch (err) {
    results.push({
      id: "public-api",
      name: `بررسی دامنه بکند (${new URL(baseBackend).hostname})`,
      target: healthApiUrl,
      status: "error",
      latencyMs: Date.now() - startApi,
      message: `عدم پاسخگویی سرویس: ${(err as Error).message}`,
      recommendation: "بررسی کنید که آیا DNS دامنه بکند به سرور اشاره دارد و کانتینر روشن است.",
    });
  }

  // 2. Check Admin Panel (panel.onito.ir)
  const startPanel = Date.now();
  try {
    const res = await fetch(panelUrl, {
      method: "GET",
      headers: { "User-Agent": "Onito-Monitor/1.0" },
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - startPanel;
    const isSuccess = res.ok || res.status === 307 || res.status === 308 || res.status === 302;
    results.push({
      id: "admin-panel",
      name: `بررسی پنل مدیریت (${new URL(panelUrl).hostname})`,
      target: panelUrl,
      status: isSuccess ? "success" : "warning",
      latencyMs: latency,
      message: isSuccess ? `سرویس فعال است (وضعیت ${res.status})` : `کد وضعیت غیرمنتظره: ${res.status}`,
      details: { status: res.status },
    });
  } catch (err) {
    results.push({
      id: "admin-panel",
      name: `بررسی پنل مدیریت (${panelUrl})`,
      target: panelUrl,
      status: "error",
      latencyMs: Date.now() - startPanel,
      message: `خطا در برقراری ارتباط: ${(err as Error).message}`,
      recommendation: "بررسی کنید که کانتینر admin-panel در Coolify فعال باشد و دامنه به آن متصل باشد.",
    });
  }

  // 3. Check Publisher Panel (publisher.onito.ir)
  const startPublisher = Date.now();
  try {
    const res = await fetch(publisherUrl, {
      method: "GET",
      headers: { "User-Agent": "Onito-Monitor/1.0" },
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - startPublisher;
    const isSuccess = res.ok || res.status === 307 || res.status === 308 || res.status === 302;
    results.push({
      id: "publisher-panel",
      name: `بررسی پنل ناشران (${new URL(publisherUrl).hostname})`,
      target: publisherUrl,
      status: isSuccess ? "success" : "warning",
      latencyMs: latency,
      message: isSuccess ? `سرویس فعال است (وضعیت ${res.status})` : `کد وضعیت غیرمنتظره: ${res.status}`,
      details: { status: res.status },
    });
  } catch (err) {
    results.push({
      id: "publisher-panel",
      name: `بررسی پنل ناشران (${publisherUrl})`,
      target: publisherUrl,
      status: "info",
      latencyMs: Date.now() - startPublisher,
      message: `امکان ارتباط با پنل ناشران وجود نداشت: ${(err as Error).message}`,
    });
  }

  // 4. Check Storefront
  const startStore = Date.now();
  try {
    const res = await fetch(storefrontUrl, {
      method: "GET",
      headers: { "User-Agent": "Onito-Monitor/1.0" },
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - startStore;
    results.push({
      id: "storefront",
      name: `بررسی فروشگاه (${new URL(storefrontUrl).hostname})`,
      target: storefrontUrl,
      status: res.ok || res.status === 307 ? "success" : "warning",
      latencyMs: latency,
      message: `وضعیت پاسخ: ${res.status}`,
      details: { status: res.status },
    });
  } catch (err) {
    results.push({
      id: "storefront",
      name: `بررسی فروشگاه (${storefrontUrl})`,
      target: storefrontUrl,
      status: "info",
      latencyMs: Date.now() - startStore,
      message: `عدم دسترسی به فروشگاه: ${(err as Error).message}`,
    });
  }

  // 5. CORS Preflight Simulation for panel.onito.ir -> api.onito.ir
  const corsTestUrl = `${baseBackend}/api/v1/auth/login`;
  const startCors = Date.now();
  try {
    const res = await fetch(corsTestUrl, {
      method: "OPTIONS",
      headers: {
        Origin: panelUrl,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, Authorization",
      },
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - startCors;
    const allowOrigin = res.headers.get("access-control-allow-origin");
    const allowCreds = res.headers.get("access-control-allow-credentials");

    if (
      allowOrigin === panelUrl ||
      allowOrigin === "*" ||
      res.status === 200 ||
      res.status === 204
    ) {
      results.push({
        id: "cors-check",
        name: `تست دسترسی متقابل CORS برای ${new URL(panelUrl).hostname}`,
        target: corsTestUrl,
        status: "success",
        latencyMs: latency,
        message: `مجوز CORS تایید شد (Allow-Origin: ${allowOrigin || "OK"}, Status: ${res.status})`,
        details: {
          "access-control-allow-origin": allowOrigin,
          "access-control-allow-credentials": allowCreds,
          status: res.status,
        },
      });
    } else {
      results.push({
        id: "cors-check",
        name: `تست دسترسی متقابل CORS برای ${new URL(panelUrl).hostname}`,
        target: corsTestUrl,
        status: "error",
        latencyMs: latency,
        message: `خطای CORS: هدر Access-Control-Allow-Origin برای ${panelUrl} بازگردانده نشد!`,
        recommendation: `در متغیر محیطی بکند مقدار CORS_ORIGINS را بررسی کنید که شامل ${panelUrl} باشد. (هرچند با پروکسی /backend-api مرورگر مستقیم نیازی به CORS ندارد).`,
        details: {
          "access-control-allow-origin": allowOrigin,
          status: res.status,
        },
      });
    }
  } catch (err) {
    results.push({
      id: "cors-check",
      name: `تست دسترسی متقابل CORS برای ${panelUrl}`,
      target: corsTestUrl,
      status: "warning",
      latencyMs: Date.now() - startCors,
      message: `امکان ارسال تست CORS وجود نداشت (به دلیل عدم دسترسی به بکند): ${(err as Error).message}`,
    });
  }

  // 6. Check Internal Backend Network Candidate
  const internalCandidates = [
    process.env.BACKEND_INTERNAL_URL,
    "http://backend:4000",
    "http://127.0.0.1:4000",
    "http://localhost:4200",
  ].filter(Boolean) as string[];

  let internalResolved = false;
  for (const rawCandidate of internalCandidates) {
    const candidate = rawCandidate.replace(/\/+$/, "").replace(/\/api$/, "");
    const testUrl = `${candidate}/api/health`;
    const startInternal = Date.now();
    try {
      const res = await fetch(testUrl, {
        method: "GET",
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        results.push({
          id: "internal-backend",
          name: "بررسی اتصال شبکه داخلی کانتینر بکند",
          target: testUrl,
          status: "success",
          latencyMs: Date.now() - startInternal,
          message: `اتصال شبکه داخلی داکر با موفقیت برقرار شد (${testUrl})`,
        });
        internalResolved = true;
        break;
      }
    } catch {
      // Continue next candidate
    }
  }

  if (!internalResolved) {
    results.push({
      id: "internal-backend",
      name: "بررسی اتصال شبکه داخلی کانتینر بکند",
      target: process.env.BACKEND_INTERNAL_URL || "http://backend:4000",
      status: "info",
      latencyMs: 0,
      message:
        "سرویس بکند از طریق شبکه داخلی مستقیم داکر در دسترس این کانتینر نیست (در دپلوی سرویس‌های مجزا در Coolify طبیعی است و ارتباط باید از طریق دامنه عمومی برقرار شود).",
      recommendation:
        "در دپلوی‌های مجزای Coolify، در متغیرهای محیطی پنل حتماً BACKEND_URL=https://api.onito.ir را تنظیم فرمایید.",
    });
  }

  return NextResponse.json({
    timestamp: new Date().toISOString(),
    results,
  });
}
