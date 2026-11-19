"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  RefreshCw,
  Database,
  Server,
  Activity,
  Clock,
  CircleCheck,
  CircleAlert,
} from "lucide-react";
import type { SystemHealth } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatNumberFa } from "@/lib/format";
import { Badge, ErrorBox, Spinner } from "@/components/ui";
import DigipaySettingsCard from "@/components/DigipaySettingsCard";
import TorobPaySettingsCard from "@/components/TorobPaySettingsCard";
import CashbackSettingsCard from "@/components/CashbackSettingsCard";
import StorefrontMaintenanceCard from "@/components/StorefrontMaintenanceCard";

/** Poll interval for the live status (20 s). */
const REFRESH_MS = 20_000;
/** At what DB latency we stop calling it "fast". */
const SLOW_DB_MS = 500;

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${formatNumberFa(d)} روز و ${formatNumberFa(h)} ساعت`;
  if (h > 0) return `${formatNumberFa(h)} ساعت و ${formatNumberFa(m)} دقیقه`;
  return `${formatNumberFa(m)} دقیقه`;
}

function dotClass(ok: boolean): string {
  return ok
    ? "h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.15)]"
    : "h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 shadow-[0_0_0_3px_rgba(239,68,68,0.15)]";
}

function StatusRow({
  icon: Icon,
  title,
  ok,
  badge,
  detail,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  ok: boolean;
  badge: string;
  detail?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div
        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
          ok ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"
        }`}
      >
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-900">{title}</span>
          <Badge tone={ok ? "green" : "red"}>{badge}</Badge>
        </div>
        {detail ? (
          <div className="mt-1 text-xs leading-relaxed text-slate-500">
            {detail}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { api, me } = useAuth();

  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(
    async (manual: boolean) => {
      if (manual) setRefreshing(true);
      setError(null);
      try {
        const res = await api.health.system();
        setHealth(res);
        setLastChecked(new Date());
      } catch (err) {
        // A failed /health/system call is itself the signal: the API is
        // unreachable (or the session died) — show that as a red status.
        setHealth(null);
        setError(
          err instanceof Error
            ? err.message
            : "خطا در برقراری ارتباط با سرور. لطفاً دوباره تلاش کنید."
        );
      } finally {
        if (manual) setRefreshing(false);
      }
    },
    [api]
  );

  useEffect(() => {
    void load(false);
    timerRef.current = setInterval(() => void load(false), REFRESH_MS);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [load]);

  const dbOk = health?.database.status === "ok";

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">تنظیمات</h1>
          <p className="mt-1 text-xs text-slate-500">
            وضعیت زندهٔ سیستم — هر {formatNumberFa(REFRESH_MS / 1000)} ثانیه به‌روزرسانی می‌شود
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void load(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          بررسی مجدد
        </button>
      </header>

      {me?.roles.some((role) => role === "admin" || role === "super_admin") && <StorefrontMaintenanceCard />}

      {error && !health ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 shadow-sm">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-600">
              <CircleAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  اتصال به سرور
                </span>
                <Badge tone="red">قطع</Badge>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-red-700">{error}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                سرویس بک‌اند پاسخ نمی‌دهد؛ احتمالاً متوقف شده است. از پنل Coolify وضعیت کانتینر backend را بررسی کنید.
              </p>
            </div>
          </div>
          <ErrorBox message={error} />
        </div>
      ) : !health ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : (
        <>
          {/* Overall banner */}
          <div
            className={`mb-4 flex items-center gap-3 rounded-xl border p-4 shadow-sm ${
              health.status === "ok"
                ? "border-emerald-200 bg-emerald-50"
                : "border-amber-200 bg-amber-50"
            }`}
          >
            <CircleCheck
              className={`h-6 w-6 ${
                health.status === "ok" ? "text-emerald-600" : "text-amber-600"
              }`}
            />
            <div>
              <div className="text-sm font-bold text-slate-900">
                {health.status === "ok"
                  ? "همهٔ سرویس‌ها سالم هستند"
                  : "سیستم با محدودیت کار می‌کند"}
              </div>
              <div className="text-xs text-slate-600">
                {health.status === "ok"
                  ? "سرور و پایگاه داده به‌درستی پاسخ می‌دهند."
                  : "سرور بالا است ولی پایگاه داده پاسخ نمی‌دهد."}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <StatusRow
              icon={Server}
              title="سرور بک‌اند"
              ok={true}
              badge="در حال سرویس"
              detail={
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <Activity className="h-3.5 w-3.5" />
                    نسخه {health.version}
                  </span>
                  <span>Node {health.nodeVersion.replace("v", "")}</span>
                  <span>
                    آپ‌تایم: {formatUptime(health.uptimeSeconds)}
                  </span>
                </span>
              }
            />

            <StatusRow
              icon={Database}
              title="پایگاه داده (PostgreSQL)"
              ok={dbOk}
              badge={
                dbOk
                  ? health.database.latencyMs > SLOW_DB_MS
                    ? "کند"
                    : "متصل"
                  : "قطع"
              }
              detail={
                dbOk ? (
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      تأخیر پینگ:{" "}
                      <span className="font-semibold tabular-nums">
                        {formatNumberFa(health.database.latencyMs)} میلی‌ثانیه
                      </span>
                    </span>
                    {health.database.latencyMs > SLOW_DB_MS ? (
                      <Badge tone="amber">تأخیر بالاست</Badge>
                    ) : null}
                  </span>
                ) : (
                  <span className="block rounded-md bg-red-50 px-2 py-1.5 font-mono text-[11px] leading-relaxed text-red-700">
                    {health.database.error ?? "اتصال برقرار نشد"}
                  </span>
                )
              }
            />
          </div>          {/* Cashback: a content setting, so it lives here next to the health
              of the stack rather than in a page of its own. */}
          <CashbackSettingsCard />
      <TorobPaySettingsCard />
      <DigipaySettingsCard />

          <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 shadow-sm">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              آخرین بررسی: {" "}
              {lastChecked
                ? lastChecked.toLocaleTimeString("fa-IR")
                : "—"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className={dotClass(Boolean(dbOk))} />
              پایش خودکار فعال
            </span>
          </div>
        </>
      )}
    </div>
  );
}
