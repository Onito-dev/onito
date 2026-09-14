import { NextResponse } from "next/server";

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

export async function POST() {
  const results: DiagnosticItem[] = [];

  // 1. Check Public API (api.onito.ir)
  const publicApiUrl = process.env.PUBLIC_API_URL || "https://api.onito.ir/api/health";
  const startApi = Date.now();
  try {
    const res = await fetch(publicApiUrl, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - startApi;
    if (res.ok) {
      const data = await res.json().catch(() => null);
      results.push({
        id: "public-api",
        name: "بررسی دامنه عمومی بکند (api.onito.ir)",
        target: publicApiUrl,
        status: "success",
        latencyMs: latency,
        message: `پاسخ دریافت شد (${res.status} OK)`,
        details: { response: data },
      });
    } else {
      results.push({
        id: "public-api",
        name: "بررسی دامنه عمومی بکند (api.onito.ir)",
        target: publicApiUrl,
        status: "warning",
        latencyMs: latency,
        message: `کد وضعیت نامعتبر دریافت شد: ${res.status}`,
        recommendation: "پیکربندی دامنه api.onito.ir در سرور یا پروکسی Nginx/Traefik را بررسی کنید.",
      });
    }
  } catch (err) {
    results.push({
      id: "public-api",
      name: "بررسی دامنه عمومی بکند (api.onito.ir)",
      target: publicApiUrl,
      status: "error",
      latencyMs: Date.now() - startApi,
      message: `خطای اتصال به سرور: ${(err as Error).message}`,
      recommendation: "بررسی کنید که آیا DNS دامنه api.onito.ir به سرور اشاره دارد و پورت ۴۰۰۰ یا ۴۲۰۰ از طریق Reverse Proxy متصل است.",
    });
  }

  // 2. Check Public Panel (panel.onito.ir)
  const panelUrl = process.env.PANEL_URL || "https://panel.onito.ir";
  const startPanel = Date.now();
  try {
    const res = await fetch(panelUrl, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - startPanel;
    results.push({
      id: "public-panel",
      name: "بررسی دامنه پنل مدیریت (panel.onito.ir)",
      target: panelUrl,
      status: res.ok ? "success" : "warning",
      latencyMs: latency,
      message: res.ok ? `در دسترس است (${res.status} OK)` : `کد وضعیت: ${res.status}`,
    });
  } catch (err) {
    results.push({
      id: "public-panel",
      name: "بررسی دامنه پنل مدیریت (panel.onito.ir)",
      target: panelUrl,
      status: "error",
      latencyMs: Date.now() - startPanel,
      message: `خطا در باز کردن پنل: ${(err as Error).message}`,
      recommendation: "بررسی کنید که کانتینر admin-panel در حال اجرا بوده و دامنه panel.onito.ir روی سرور ست شده باشد.",
    });
  }

  // 3. CORS Preflight Simulation for panel.onito.ir -> api.onito.ir
  const corsTestUrl = "https://api.onito.ir/api/v1/auth/login";
  const startCors = Date.now();
  try {
    const res = await fetch(corsTestUrl, {
      method: "OPTIONS",
      headers: {
        Origin: "https://panel.onito.ir",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, Authorization",
      },
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - startCors;
    const allowOrigin = res.headers.get("access-control-allow-origin");
    const allowCreds = res.headers.get("access-control-allow-credentials");

    if (
      allowOrigin === "https://panel.onito.ir" ||
      allowOrigin === "*" ||
      res.status === 200 ||
      res.status === 204
    ) {
      results.push({
        id: "cors-check",
        name: "تست دسترسی متقابل CORS برای panel.onito.ir",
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
        name: "تست دسترسی متقابل CORS برای panel.onito.ir",
        target: corsTestUrl,
        status: "error",
        latencyMs: latency,
        message: `خطای CORS: هدر Access-Control-Allow-Origin برای panel.onito.ir بازگردانده نشد!`,
        recommendation: "در متغیر محیطی بکند، مقدار CORS_ORIGINS را بررسی کنید تا حتماً https://panel.onito.ir در آن وجود داشته باشد.",
        details: {
          "access-control-allow-origin": allowOrigin,
          status: res.status,
        },
      });
    }
  } catch (err) {
    results.push({
      id: "cors-check",
      name: "تست دسترسی متقابل CORS برای panel.onito.ir",
      target: corsTestUrl,
      status: "warning",
      latencyMs: Date.now() - startCors,
      message: `امکان ارسال درخواست تست CORS وجود نداشت: ${(err as Error).message}`,
      recommendation: "در صورت استفاده از پروکسی داخلی /backend-api در پنل ادمین، نیازی به CORS مستقیم مرورگر نیست.",
    });
  }

  // 4. Check Internal Backend URL
  const internalCandidates = [
    process.env.BACKEND_INTERNAL_URL,
    "http://backend:4000",
    "http://localhost:4200",
    "http://127.0.0.1:4000",
  ].filter(Boolean) as string[];

  let internalResolved = false;
  for (const rawCandidate of internalCandidates) {
    const candidate = rawCandidate.replace(/\/+$/, "").replace(/\/api$/, "");
    const testUrl = `${candidate}/api/health`;
    const startInternal = Date.now();
    try {
      const res = await fetch(testUrl, {
        method: "GET",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        results.push({
          id: "internal-backend",
          name: "بررسی اتصال شبکه داخلی با بکند",
          target: testUrl,
          status: "success",
          latencyMs: Date.now() - startInternal,
          message: `اتصال داخلی با موفقیت برقرار شد (${testUrl})`,
        });
        internalResolved = true;
        break;
      }
    } catch {
      // Try next candidate
    }
  }

  if (!internalResolved) {
    results.push({
      id: "internal-backend",
      name: "بررسی اتصال شبکه داخلی با بکند",
      target: process.env.BACKEND_INTERNAL_URL || "http://backend:4000",
      status: "info",
      latencyMs: 0,
      message: "سرویس بکند روی شبکه داخلی کانتینر شناسایی نشد (در صورت اجرای لوکال مستقل یا جداگانه طبیعی است).",
      recommendation: "اگر از docker-compose استفاده می‌کنید، متغیر BACKEND_INTERNAL_URL=http://backend:4000 را بررسی کنید.",
    });
  }

  return NextResponse.json({
    timestamp: new Date().toISOString(),
    results,
  });
}
