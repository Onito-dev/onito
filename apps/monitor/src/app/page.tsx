"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Filter,
  Globe,
  Info,
  Key,
  Lock,
  LogOut,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type { LogEntry } from "@onito/logger";
import type { DiagnosticItem } from "@/app/api/diagnostics/route";
import type { ServiceStatus } from "@/app/api/services/route";
import type { AppStats } from "@/lib/storage";

export default function MonitorPage() {
  // Auth state
  const [authState, setAuthState] = useState<"checking" | "authenticated" | "unauthenticated">("checking");
  const [tokenInput, setTokenInput] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [isConfigured, setIsConfigured] = useState(true);

  // Dashboard state
  const [activeTab, setActiveTab] = useState<"logs" | "services" | "diagnostics" | "guide">("logs");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState({
    total: 0,
    error: 0,
    warn: 0,
    info: 0,
    http: 0,
    debug: 0,
  });

  const [loading, setLoading] = useState(false);
  // Stats window: an all-time "health rate" is meaningless (one old error
  // colours today) and, worse, 0 logs used to render as 100% healthy.
  const [logWindow, setLogWindow] = useState<number>(1440);
  const [appInventory, setAppInventory] = useState<AppStats[]>([]);
  const [selectedApp, setSelectedApp] = useState<string>("all");
  const [selectedLevel, setSelectedLevel] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshInterval, setRefreshInterval] = useState<number>(3000); // 3s
  const [selectedLog, setSelectedLog] = useState<LogEntry | null>(null);
  const [copied, setCopied] = useState(false);

  // Diagnostics state
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
  const [diagnosticResults, setDiagnosticResults] = useState<DiagnosticItem[]>([]);
  const [diagnosticTime, setDiagnosticTime] = useState<string | null>(null);

  // Live service status state
  const [services, setServices] = useState<ServiceStatus[]>([]);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [servicesTime, setServicesTime] = useState<string | null>(null);
  const [bufferInfo, setBufferInfo] = useState<{ totalBuffered: number; lastLogAt: string | null }>({
    totalBuffered: 0,
    lastLogAt: null,
  });

  const prevErrorCountRef = useRef(0);

  // 1. Check Auth on mount
  const checkAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/auth");
      if (res.ok) {
        const data = await res.json();
        setIsConfigured(data.configured);
        if (data.authenticated) {
          setAuthState("authenticated");
        } else {
          setAuthState("unauthenticated");
        }
      } else {
        setAuthState("unauthenticated");
      }
    } catch {
      setAuthState("unauthenticated");
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  // 2. Fetch logs (only if authenticated)
  const fetchLogs = useCallback(async () => {
    if (authState !== "authenticated") return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedApp !== "all") params.set("app", selectedApp);
      if (selectedLevel !== "all") params.set("level", selectedLevel);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      params.set("limit", "100");
      params.set("windowMinutes", String(logWindow));

      const res = await fetch(`/api/logs?${params.toString()}`);
      if (res.status === 401) {
        setAuthState("unauthenticated");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
        setTotal(data.total || 0);
        setAppInventory(data.apps || []);
        if (data.stats) {
          setStats(data.stats);
          prevErrorCountRef.current = data.stats.error;
        }
      }
    } catch {
      // Ignore poll error
    } finally {
      setLoading(false);
    }
  }, [authState, selectedApp, selectedLevel, searchQuery, logWindow]);

  // 3. Fetch live service status (real probes, not a log-derived guess)
  const fetchServices = useCallback(async () => {
    if (authState !== "authenticated") return;
    setServicesLoading(true);
    try {
      const res = await fetch("/api/services");
      if (res.status === 401) {
        setAuthState("unauthenticated");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setServices(data.services || []);
        setServicesTime(data.timestamp || null);
        if (data.logs) {
          setBufferInfo({
            totalBuffered: data.logs.totalBuffered ?? 0,
            lastLogAt: data.logs.lastLogAt ?? null,
          });
          setAppInventory(data.logs.apps || []);
        }
      }
    } catch {
      // Ignore poll error
    } finally {
      setServicesLoading(false);
    }
  }, [authState]);

  // Polling when authenticated
  useEffect(() => {
    if (authState === "authenticated") {
      void fetchLogs();
      void fetchServices();
    }
  }, [authState, fetchLogs, fetchServices]);

  useEffect(() => {
    if (authState !== "authenticated" || refreshInterval <= 0) return;
    const interval = setInterval(() => {
      void fetchLogs();
    }, refreshInterval);
    return () => clearInterval(interval);
  }, [authState, fetchLogs, refreshInterval]);

  useEffect(() => {
    if (authState !== "authenticated" || refreshInterval <= 0) return;
    // Service probes hit real domains, so they run on a slower cadence than
    // the log stream.
    const interval = setInterval(() => {
      void fetchServices();
    }, Math.max(refreshInterval, 15000));
    return () => clearInterval(interval);
  }, [authState, fetchServices, refreshInterval]);

  // Handle Login
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenInput.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAuthState("authenticated");
      } else {
        setAuthError(data.error || "توکن نامعتبر است.");
      }
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthLoading(false);
    }
  }

  // Handle Logout
  async function handleLogout() {
    try {
      await fetch("/api/auth", { method: "DELETE" });
    } catch {
      // Ignore
    }
    setAuthState("unauthenticated");
    setLogs([]);
    setDiagnosticResults([]);
    setServices([]);
    setAppInventory([]);
    setBufferInfo({ totalBuffered: 0, lastLogAt: null });
  }

  // Handle Clear Logs
  async function handleClearLogs() {
    if (!confirm("آیا از پاک‌سازی تمام لاگ‌های ذخیره شده اطمینان دارید؟")) return;
    try {
      const res = await fetch("/api/logs", { method: "DELETE" });
      if (res.status === 401) {
        setAuthState("unauthenticated");
        return;
      }
      setAppInventory([]);
      void fetchLogs();
      void fetchServices();
    } catch {
      // Ignore
    }
  }

  // Handle Export Logs
  function handleExportLogs() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(logs, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `onito-logs-${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  }

  // Run Diagnostics
  async function runDiagnostics() {
    setDiagnosticsLoading(true);
    try {
      const res = await fetch("/api/diagnostics", { method: "POST" });
      if (res.status === 401) {
        setAuthState("unauthenticated");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setDiagnosticResults(data.results || []);
        setDiagnosticTime(data.timestamp);
      }
    } catch (err) {
      alert("خطا در اجرای تست تشخیصی: " + (err as Error).message);
    } finally {
      setDiagnosticsLoading(false);
    }
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function formatTime(iso: string) {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch {
      return iso;
    }
  }

  /** "۳ دقیقه پیش" style staleness, so a silent service is obvious at a glance. */
  function timeAgo(iso: string | null): string {
    if (!iso) return "هیچوقت";
    const diffMs = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(diffMs)) return "—";
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return "همین حالا";
    if (minutes < 60) return `${minutes.toLocaleString("fa-IR")} دقیقه پیش`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours.toLocaleString("fa-IR")} ساعت پیش`;
    return `${Math.floor(hours / 24).toLocaleString("fa-IR")} روز پیش`;
  }

  const EXPECTED_LOG_APPS: Array<{ key: string; label: string }> = [
    { key: "backend", label: "بکند" },
    { key: "admin-panel", label: "پنل ادمین" },
    { key: "publisher-panel", label: "پنل ناشران" },
    { key: "storefront", label: "فروشگاه" },
  ];

  // A service that has never sent a log cannot be distinguished from a broken
  // sender — surface it instead of silently showing an empty stream.
  const silentApps = EXPECTED_LOG_APPS.filter(
    (service) => !appInventory.some((entry) => entry.app === service.key)
  );
  const healthyServices = services.filter((service) => service.status === "up").length;
  const failingServices = services.filter((service) => service.status === "down").length;
  // Error-free share of the window's logs; only meaningful with data.
  const healthRate = Math.max(0, Math.round(((stats.total - stats.error) / stats.total) * 100));
  const windowLabel =
    logWindow >= 1440
      ? `${(logWindow / 1440).toLocaleString("fa-IR")} روز اخیر`
      : logWindow >= 60
      ? `${(logWindow / 60).toLocaleString("fa-IR")} ساعت اخیر`
      : logWindow > 0
      ? `${logWindow.toLocaleString("fa-IR")} دقیقه اخیر`
      : "تمام تاریخچه";

  // ═════════════════════════════════════════════════════════════════════════
  // RENDER: Loading Auth Check
  // ═════════════════════════════════════════════════════════════════════════
  if (authState === "checking") {
    return (
      <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col items-center justify-center font-sans">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/20 animate-pulse mb-4">
          <Activity className="h-6 w-6 text-white" />
        </div>
        <p className="text-sm font-semibold text-slate-400">در حال بررسی دسترسی امنیتی مانیتورینگ...</p>
      </div>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // RENDER: Token Login Screen
  // ═════════════════════════════════════════════════════════════════════════
  if (authState === "unauthenticated") {
    return (
      <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col items-center justify-center p-4 font-sans relative overflow-hidden">
        {/* Ambient decorative blobs */}
        <div className="absolute top-1/4 -right-20 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-1/4 -left-20 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="w-full max-w-md relative z-10">
          <div className="text-center mb-8">
            <div className="mx-auto mb-4 h-16 w-16 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-xl shadow-indigo-500/25 ring-1 ring-white/20">
              <Lock className="h-8 w-8 text-white" />
            </div>
            <h1 className="text-2xl font-black text-white tracking-tight">ورود به سامانه مانیتورینگ اونیتو</h1>
            <p className="mt-2 text-xs text-slate-400 leading-relaxed max-w-xs mx-auto">
              مشاهده لاگ‌ها، عیب‌یابی شبکه و تست اتصال سرورها مستلزم احراز هویت با توکن امنیتی است.
            </p>
          </div>

          <form
            onSubmit={handleLogin}
            className="rounded-2xl border border-slate-800/80 bg-slate-900/80 backdrop-blur-xl p-6 md:p-8 shadow-2xl shadow-black/40 space-y-5"
          >
            {authError ? (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs leading-relaxed">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{authError}</span>
              </div>
            ) : null}

            {!isConfigured ? (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs leading-relaxed">
                <AlertOctagon className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <span>
                  توجه: متغیر <code>MONITOR_AUTH_TOKEN</code> در محیط سرور (Coolify) خالی است. لطفاً توکن را در تنظیمات سرویس مانیتور اضافه نمایید.
                </span>
              </div>
            ) : null}

            <div>
              <label htmlFor="monitor-token" className="mb-2 block text-xs font-semibold text-slate-300">
                توکن امنیتی مانیتورینگ (MONITOR_AUTH_TOKEN)
              </label>
              <div className="relative">
                <input
                  id="monitor-token"
                  type={showToken ? "text" : "password"}
                  dir="ltr"
                  autoComplete="current-password"
                  required
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="توکن امنیتی تعریف شده در .env"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/60 px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none transition-all focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition-colors p-1"
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authLoading || !tokenInput.trim()}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white font-bold py-3 px-4 text-sm transition-all shadow-lg shadow-indigo-600/25 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {authLoading ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Key className="h-4 w-4" />
              )}
              <span>ورود به سامانه مانیتورینگ</span>
            </button>

            <div className="pt-2 border-t border-slate-800/60 text-center">
              <p className="text-[11px] text-slate-500 leading-relaxed">
                این توکن در Coolify تحت عنوان <code>MONITOR_AUTH_TOKEN</code> تنظیم می‌شود.
              </p>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // RENDER: Authenticated Dashboard
  // ═════════════════════════════════════════════════════════════════════════
  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col font-sans">
      {/* Top Navigation Bar */}
      <header className="border-b border-slate-800/80 bg-slate-900/60 backdrop-blur-md sticky top-0 z-30 px-4 lg:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/20 ring-1 ring-white/20">
              <Activity className="h-5 w-5 text-white animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-black text-white tracking-tight">سامانه مانیتورینگ اونیتو</h1>
                <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  Onito Telemetry
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <ShieldCheck className="h-3 w-3 text-emerald-400" />
                  ورود امن
                </span>
              </div>
              <p className="text-xs text-slate-400">پایش زنده سلامت، ردیابی خطاها و عیب‌یابی اتصال سرور</p>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center flex-wrap gap-2">
            {/* Auto refresh dropdown */}
            <div className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700/60 rounded-lg px-2.5 py-1.5 text-xs text-slate-300">
              <Radio className={`h-3.5 w-3.5 ${refreshInterval > 0 ? "text-emerald-400 animate-ping" : "text-slate-500"}`} />
              <span>بروزرسانی زنده:</span>
              <select
                value={refreshInterval}
                onChange={(e) => setRefreshInterval(Number(e.target.value))}
                className="bg-transparent border-0 text-indigo-300 focus:ring-0 text-xs font-semibold cursor-pointer outline-none"
              >
                <option value={1000} className="bg-slate-800 text-white">هر ۱ ثانیه</option>
                <option value={3000} className="bg-slate-800 text-white">هر ۳ ثانیه</option>
                <option value={5000} className="bg-slate-800 text-white">هر ۵ ثانیه</option>
                <option value={0} className="bg-slate-800 text-white">غیرفعال (دستی)</option>
              </select>
            </div>

            {/* Statistics window */}
            <div className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700/60 rounded-lg px-2.5 py-1.5 text-xs text-slate-300">
              <Filter className="h-3.5 w-3.5 text-indigo-300" />
              <span>بازه آماری:</span>
              <select
                value={logWindow}
                onChange={(e) => setLogWindow(Number(e.target.value))}
                className="bg-transparent border-0 text-indigo-300 focus:ring-0 text-xs font-semibold cursor-pointer outline-none"
              >
                <option value={60} className="bg-slate-800 text-white">۱ ساعت اخیر</option>
                <option value={360} className="bg-slate-800 text-white">۶ ساعت اخیر</option>
                <option value={1440} className="bg-slate-800 text-white">۲۴ ساعت اخیر</option>
                <option value={10080} className="bg-slate-800 text-white">۷ روز اخیر</option>
                <option value={0} className="bg-slate-800 text-white">تمام تاریخچه</option>
              </select>
            </div>

            <button
              onClick={() => {
                void fetchLogs();
                void fetchServices();
              }}
              className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
              title="بارگذاری مجدد"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>بروزرسانی</span>
            </button>

            <button
              onClick={handleExportLogs}
              className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
              title="دانلود لاگ‌ها"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              <span>خروجی</span>
            </button>

            <button
              onClick={handleClearLogs}
              className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 transition-colors"
              title="پاک کردن لاگ‌ها"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>پاک‌سازی</span>
            </button>

            {/* Logout Button */}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-rose-300 hover:text-rose-200 transition-colors"
              title="خروج از مانیتورینگ"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="max-w-7xl mx-auto mt-3 flex border-t border-slate-800/60 pt-2 gap-2">
          <button
            onClick={() => setActiveTab("logs")}
            className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
              activeTab === "logs"
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            <span>جریان زنده لاگ‌ها ({stats.total})</span>
          </button>

          <button
            onClick={() => {
              setActiveTab("services");
              void fetchServices();
            }}
            className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
              activeTab === "services"
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
            }`}
          >
            <Server className="h-3.5 w-3.5" />
            <span>
              وضعیت سرویس‌ها
              {failingServices > 0 ? (
                <span className="mr-1.5 px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 text-[10px]">
                  {failingServices.toLocaleString("fa-IR")} قطع
                </span>
              ) : services.length > 0 ? (
                <span className="mr-1.5 px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-200 text-[10px]">
                  {healthyServices.toLocaleString("fa-IR")} سالم
                </span>
              ) : null}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab("diagnostics");
              if (diagnosticResults.length === 0) void runDiagnostics();
            }}
            className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
              activeTab === "diagnostics"
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>عیب‌یابی سرور و تست CORS</span>
          </button>

          <button
            onClick={() => setActiveTab("guide")}
            className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
              activeTab === "guide"
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
            }`}
          >
            <Info className="h-3.5 w-3.5" />
            <span>راهنمای Coolify و متغیرها</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto w-full px-4 lg:px-8 py-6 flex-1 flex flex-col gap-6">
        {/* KPI Stats Overview Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-slate-900/60 border border-slate-800 p-3.5 rounded-xl">
            <span className="text-slate-400 text-xs font-medium block">رویدادها ({windowLabel})</span>
            <span className="text-xl font-black text-white mt-1 block">{stats.total.toLocaleString("fa-IR")}</span>
          </div>

          <div className="bg-rose-500/10 border border-rose-500/20 p-3.5 rounded-xl">
            <span className="text-rose-400 text-xs font-medium block">خطاهای سیستمی</span>
            <span className="text-xl font-black text-rose-300 mt-1 block">{stats.error.toLocaleString("fa-IR")}</span>
          </div>

          <div className="bg-amber-500/10 border border-amber-500/20 p-3.5 rounded-xl">
            <span className="text-amber-400 text-xs font-medium block">هشدارها</span>
            <span className="text-xl font-black text-amber-300 mt-1 block">{stats.warn.toLocaleString("fa-IR")}</span>
          </div>

          <div className="bg-purple-500/10 border border-purple-500/20 p-3.5 rounded-xl">
            <span className="text-purple-400 text-xs font-medium block">درخواست‌های HTTP</span>
            <span className="text-xl font-black text-purple-300 mt-1 block">{stats.http.toLocaleString("fa-IR")}</span>
          </div>

          <div className="bg-blue-500/10 border border-blue-500/20 p-3.5 rounded-xl">
            <span className="text-blue-400 text-xs font-medium block">اطلاعیه‌ها (Info)</span>
            <span className="text-xl font-black text-blue-300 mt-1 block">{stats.info.toLocaleString("fa-IR")}</span>
          </div>

          <div
            className={`p-3.5 rounded-xl border ${
              stats.total === 0
                ? "bg-slate-900/60 border-slate-800"
                : healthRate >= 99
                ? "bg-emerald-500/10 border-emerald-500/20"
                : healthRate >= 90
                ? "bg-amber-500/10 border-amber-500/20"
                : "bg-rose-500/10 border-rose-500/20"
            }`}
          >
            <span className="text-slate-400 text-xs font-medium block">نرخ سلامت لاگ‌ها</span>
            <span
              className={`text-xl font-black mt-1 block ${
                stats.total === 0
                  ? "text-slate-400"
                  : healthRate >= 99
                  ? "text-emerald-300"
                  : healthRate >= 90
                  ? "text-amber-300"
                  : "text-rose-300"
              }`}
            >
              {stats.total === 0 ? "بدون داده" : `${healthRate}%`}
            </span>
            <span className="text-[10px] text-slate-500 mt-0.5 block">
              {stats.total === 0 ? "هیچ لاگی دریافت نشد" : windowLabel}
            </span>
          </div>
        </div>

        {/* Silent-sender warning: an empty stream is a symptom, not health */}
        {silentApps.length > 0 && (
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs leading-relaxed">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div>
              <strong className="text-amber-100">
                از این سرویس‌ها هیچ لاگی دریافت نشده است: {" "}
                {silentApps.map((s) => s.label).join("، ")}
              </strong>
              <p className="mt-1 text-amber-200/80">
                اگر سرویس در حال اجراست، یعنی ارسال لاگ آن به مانیتور برقرار نیست. در متغیرهای محیطی همان سرویس
                مقادیر <code className="font-mono-code">MONITOR_URL</code> و{" "}
                <code className="font-mono-code">MONITOR_AUTH_TOKEN</code> باید تنظیم شده و توکن دقیقاً برابر توکن این
                سرویس مانیتور باشد (در دپلوی سرویس‌های مجزا، آدرس داخلی <code className="font-mono-code">http://monitor:3003</code> کار نمی‌کند).
              </p>
            </div>
          </div>
        )}

        {/* TAB 1: LOGS STREAM */}
        {activeTab === "logs" && (
          <div className="flex flex-col gap-4 flex-1">
            {/* Filter Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/40 border border-slate-800 p-3 rounded-xl">
              <div className="flex items-center flex-wrap gap-2">
                {/* Search */}
                <div className="relative min-w-[240px]">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    placeholder="جستجو در پیام، مسیر یا جزئیات..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg pr-9 pl-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Filter by App */}
                <select
                  value={selectedApp}
                  onChange={(e) => setSelectedApp(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="all">تمام اپلیکیشن‌ها</option>
                  <option value="backend">بکند (backend)</option>
                  <option value="admin-panel">پنل ادمین (admin-panel)</option>
                  <option value="publisher-panel">پنل ناشران (publisher-panel)</option>
                  <option value="storefront">فروشگاه (storefront)</option>
                </select>

                {/* Filter by Level */}
                <select
                  value={selectedLevel}
                  onChange={(e) => setSelectedLevel(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="all">تمام سطوح لاگ</option>
                  <option value="error">خطاها (Error)</option>
                  <option value="warn">هشدارها (Warn)</option>
                  <option value="http">درخواست‌های HTTP</option>
                  <option value="info">اطلاعات (Info)</option>
                  <option value="debug">دیباگ (Debug)</option>
                </select>
              </div>

              <div className="text-xs text-slate-400">
                نمایش {logs.length} از {total} لاگ
              </div>
            </div>

            {/* Logs Table / Stream */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden shadow-xl flex-1">
              {logs.length === 0 ? (
                <div className="p-12 text-center text-slate-500 flex flex-col items-center justify-center">
                  <Activity className="h-10 w-10 text-slate-700 mb-3" />
                  <p className="font-bold text-slate-400">هنوز لاگی ثبت نشده است</p>
                  <p className="text-xs text-slate-600 mt-1 max-w-sm">
                    با اجرای اپلیکیشن‌ها یا انجام درخواست‌های تست در تب «عیب‌یابی سرور»، وقایع به صورت زنده در این بخش نمایش داده خواهند شد.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/60 overflow-x-auto">
                  {logs.map((log) => {
                    const isErr = log.level === "error";
                    const isWarn = log.level === "warn";
                    const isHttp = log.level === "http";

                    return (
                      <div
                        key={log.id}
                        onClick={() => setSelectedLog(log)}
                        className={`p-3.5 hover:bg-slate-900/80 cursor-pointer transition-colors flex items-start justify-between gap-3 text-xs ${
                          isErr ? "bg-rose-500/5 hover:bg-rose-500/10" : ""
                        }`}
                      >
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          {/* Level badge */}
                          <span
                            className={`px-2 py-0.5 rounded font-mono-code font-bold text-[10px] uppercase shrink-0 ${
                              isErr
                                ? "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                                : isWarn
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                : isHttp
                                ? "bg-purple-500/20 text-purple-300 border border-purple-500/30"
                                : "bg-blue-500/20 text-blue-300 border border-blue-500/30"
                            }`}
                          >
                            {log.level}
                          </span>

                          {/* App badge */}
                          <span className="px-2 py-0.5 rounded font-mono-code text-[11px] font-semibold bg-slate-800 text-indigo-300 shrink-0">
                            {log.app}
                          </span>

                          {/* Context if available */}
                          {log.context && (
                            <span className="text-slate-500 text-[11px] font-mono-code shrink-0 hidden sm:inline">
                              [{log.context}]
                            </span>
                          )}

                          {/* Message and optional Request details */}
                          <div className="min-w-0 flex-1">
                            <span className="text-slate-200 font-medium break-words block">
                              {log.message}
                            </span>
                            {log.req && (
                              <div className="flex items-center gap-2 mt-1 text-[11px] font-mono-code text-slate-400">
                                <span className="text-indigo-400 font-bold">{log.req.method}</span>
                                <span className="truncate">{log.req.url}</span>
                                {log.req.status && (
                                  <span
                                    className={`font-bold ${
                                      log.req.status >= 500
                                        ? "text-rose-400"
                                        : log.req.status >= 400
                                        ? "text-amber-400"
                                        : "text-emerald-400"
                                    }`}
                                  >
                                    ({log.req.status})
                                  </span>
                                )}
                                {log.req.durationMs !== undefined && (
                                  <span className="text-slate-500">{log.req.durationMs}ms</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Timestamp */}
                        <span className="text-slate-500 text-[11px] font-mono-code shrink-0">
                          {formatTime(log.timestamp)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: LIVE SERVICE STATUS */}
        {activeTab === "services" && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 p-4 rounded-xl">
              <div>
                <h2 className="text-sm font-black text-white">وضعیت زنده سرویس‌ها و بررسی ارسال لاگ</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  هر سرویس مستقیماً بررسی می‌شود (سلامت بکند، اتصال دیتابیس، گیتوی پیامک/OTP، پنل‌ها و فروشگاه) — نه از روی لاگ‌ها.
                  {servicesTime ? ` آخرین بررسی: ${formatTime(servicesTime)}` : ""}
                </p>
              </div>

              <button
                onClick={() => void fetchServices()}
                disabled={servicesLoading}
                className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 transition-all disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${servicesLoading ? "animate-spin" : ""}`} />
                <span>بررسی مجدد همه سرویس‌ها</span>
              </button>
            </div>

            {/* Log delivery inventory */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <h3 className="text-xs font-black text-white flex items-center gap-2">
                  <Radio className="h-3.5 w-3.5 text-indigo-400" />
                  <span>وضعیت دریافت لاگ از سرویس‌ها</span>
                </h3>
                <span className="text-[11px] text-slate-500">
                  {bufferInfo.totalBuffered.toLocaleString("fa-IR")} لاگ در حافظه — آخرین دریافت:{" "}
                  {timeAgo(bufferInfo.lastLogAt)}
                </span>
              </div>
              <div className="divide-y divide-slate-800/60">
                {EXPECTED_LOG_APPS.map((service) => {
                  const entry = appInventory.find((a) => a.app === service.key);
                  return (
                    <div key={service.key} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2">
                        {entry ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <AlertOctagon className="h-4 w-4 text-rose-400" />
                        )}
                        <span className="font-bold text-slate-200">{service.label}</span>
                        <span className="font-mono-code text-[10px] text-slate-500 bg-slate-800/80 px-2 py-0.5 rounded">
                          {service.key}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono-code text-[11px] text-slate-400">
                        {entry ? (
                          <>
                            <span>{entry.count.toLocaleString("fa-IR")} لاگ</span>
                            {entry.errors > 0 && <span className="text-rose-400">{entry.errors} خطا</span>}
                            {entry.warns > 0 && <span className="text-amber-300">{entry.warns} هشدار</span>}
                            <span className="text-slate-500">آخرین: {timeAgo(entry.lastAt)}</span>
                          </>
                        ) : (
                          <span className="text-rose-300">هیچ لاگی دریافت نشده — ارسال لاگ این سرویس را بررسی کنید</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Service cards */}
            <div className="space-y-3">
              {services.length === 0 ? (
                <div className="p-10 text-center text-slate-500 bg-slate-900/40 border border-slate-800 rounded-xl">
                  <Server className="h-9 w-9 text-slate-700 mx-auto mb-3" />
                  <p className="font-bold text-slate-400">در حال دریافت وضعیت سرویس‌ها…</p>
                  <button
                    onClick={() => void fetchServices()}
                    className="mt-3 text-xs text-indigo-400 hover:text-indigo-300 font-bold"
                  >
                    بررسی دستی سرویس‌ها
                  </button>
                </div>
              ) : (
                services.map((service) => {
                  const tone =
                    service.status === "up"
                      ? "bg-emerald-500/5 border-emerald-500/20"
                      : service.status === "degraded"
                      ? "bg-amber-500/5 border-amber-500/25"
                      : service.status === "down"
                      ? "bg-rose-500/5 border-rose-500/30"
                      : "bg-slate-900/40 border-slate-800";
                  const chip =
                    service.status === "up"
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : service.status === "degraded"
                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                      : service.status === "down"
                      ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                      : "bg-slate-700/40 text-slate-300 border-slate-600/40";
                  const label =
                    service.status === "up"
                      ? "سالم"
                      : service.status === "degraded"
                      ? "هشدار"
                      : service.status === "down"
                      ? "قطع"
                      : "تنظیم نشده";

                  return (
                    <div key={service.id} className={`p-4 rounded-xl border ${tone}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="mt-0.5">
                            {service.status === "up" ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                            ) : service.status === "degraded" ? (
                              <AlertTriangle className="h-5 w-5 text-amber-400" />
                            ) : service.status === "down" ? (
                              <AlertOctagon className="h-5 w-5 text-rose-400" />
                            ) : (
                              <Info className="h-5 w-5 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center flex-wrap gap-2">
                              <h3 className="text-sm font-bold text-white">{service.name}</h3>
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${chip}`}>{label}</span>
                              {service.category === "infra" && (
                                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] font-bold">
                                  زیرساخت
                                </span>
                              )}
                              <span className="text-[11px] font-mono-code text-slate-500 truncate">{service.target}</span>
                            </div>
                            <p className="text-xs mt-1 text-slate-300 font-medium">{service.message}</p>

                            {service.recommendation && (
                              <div className="mt-2.5 p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-amber-300 flex items-start gap-2">
                                <Info className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                                <div className="leading-relaxed">
                                  <strong className="text-amber-200">راهکار: </strong>
                                  {service.recommendation}
                                </div>
                              </div>
                            )}

                            {service.details && Object.keys(service.details).length > 0 && (
                              <pre className="mt-2 p-2 rounded bg-slate-950 text-[11px] font-mono-code text-slate-400 overflow-x-auto max-h-36">
                                {JSON.stringify(service.details, null, 2)}
                              </pre>
                            )}
                          </div>
                        </div>

                        {service.latencyMs > 0 && (
                          <span className="text-[11px] font-mono-code font-bold text-slate-400 shrink-0">
                            {service.latencyMs}ms
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 3: DIAGNOSTICS & CORS TEST */}
        {activeTab === "diagnostics" && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 p-4 rounded-xl">
              <div>
                <h2 className="text-sm font-black text-white">عیب‌یابی خودکار شبکه، CORS و اتصالات بین کانتینرها</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  این ابزار سلامت دامنه عمومی بکند، وضعیت پنل، دسترسی CORS و اتصالات شبکه داخلی را ارزیابی می‌کند.
                </p>
              </div>

              <button
                onClick={runDiagnostics}
                disabled={diagnosticsLoading}
                className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-all shadow-md shadow-indigo-600/30 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${diagnosticsLoading ? "animate-spin" : ""}`} />
                <span>اجرای تست جامع شبکه</span>
              </button>
            </div>

            {diagnosticTime && (
              <span className="text-xs text-slate-500">
                آخرین زمان اجرای تست: {formatTime(diagnosticTime)}
              </span>
            )}

            {/* Diagnostic Results Cards */}
            <div className="space-y-3">
              {diagnosticResults.map((item) => {
                const isOk = item.status === "success";
                const isErr = item.status === "error";
                const isWarn = item.status === "warning";

                return (
                  <div
                    key={item.id}
                    className={`p-4 rounded-xl border transition-all ${
                      isOk
                        ? "bg-emerald-500/5 border-emerald-500/20"
                        : isErr
                        ? "bg-rose-500/5 border-rose-500/30"
                        : isWarn
                        ? "bg-amber-500/5 border-amber-500/20"
                        : "bg-slate-900/40 border-slate-800"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5">
                          {isOk ? (
                            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                          ) : isErr ? (
                            <AlertOctagon className="h-5 w-5 text-rose-400" />
                          ) : isWarn ? (
                            <AlertTriangle className="h-5 w-5 text-amber-400" />
                          ) : (
                            <Info className="h-5 w-5 text-blue-400" />
                          )}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-white">{item.name}</h3>
                            <span className="text-[11px] font-mono-code text-slate-500 bg-slate-800/80 px-2 py-0.5 rounded">
                              {item.target}
                            </span>
                          </div>
                          <p className="text-xs mt-1 text-slate-300 font-medium">{item.message}</p>

                          {item.recommendation && (
                            <div className="mt-2.5 p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-amber-300 flex items-start gap-2">
                              <Info className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                              <div className="leading-relaxed">
                                <strong className="text-amber-200">راهکار رفع مشکل: </strong>
                                {item.recommendation}
                              </div>
                            </div>
                          )}

                          {item.details && (
                            <pre className="mt-2 p-2 rounded bg-slate-950 text-[11px] font-mono-code text-slate-400 overflow-x-auto max-h-36">
                              {JSON.stringify(item.details, null, 2)}
                            </pre>
                          )}
                        </div>
                      </div>

                      {item.latencyMs > 0 && (
                        <span className="text-[11px] font-mono-code font-bold text-slate-400 shrink-0">
                          {item.latencyMs}ms
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: GUIDE & CONFIGURATION */}
        {activeTab === "guide" && (
          <div className="flex flex-col gap-4 text-xs">
            {/* Guide Card 0 - Token Auth */}
            <div className="p-5 rounded-xl bg-slate-900/60 border border-slate-800">
              <h3 className="font-bold text-emerald-400 text-sm mb-2 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" />
                <span>۱. تنظیم توکن امنیتی مانیتورینگ (MONITOR_AUTH_TOKEN)</span>
              </h3>
              <p className="text-slate-400 mb-3 leading-relaxed">
                سامانه مانیتورینگ برای محافظت از اطلاعات حساس و جلوگیری از دسترسی افراد غیرمجاز، مجهز به احراز هویت با توکن است.
                کافیست در سرویس مانیتورینگ در Coolify متغیر زیر را تعریف نمایید:
              </p>
              <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-emerald-400 font-mono-code text-xs mb-3">
{`MONITOR_AUTH_TOKEN=یک-رمز-یا-توکن-تصادفی-بسیار-قوی`}
              </pre>
              <p className="text-slate-400 leading-relaxed">
                همچنین سایر اپلیکیشن‌ها (مانند backend، admin-panel و publisher-panel) نیز در صورتی که بخواهند لاگ‌های خود را به این سامانه ارسال کنند، همین متغیر را با همین مقدار دریافت می‌کنند.
              </p>
            </div>

            {/* Guide Step 1 - Port 4000 in Coolify */}
            <div className="p-5 rounded-xl bg-slate-900/60 border border-slate-800">
              <h3 className="font-bold text-indigo-300 text-sm mb-2 flex items-center gap-2">
                <AlertOctagon className="h-4 w-4 text-amber-400" />
                <span>۲. حل قطعی خطای ۵۰۲ در api.onito.ir (مهم‌ترین نکته Coolify)</span>
              </h3>
              <p className="text-slate-400 mb-2 leading-relaxed">
                اگر هنگام فراخوانی <code>https://api.onito.ir</code> با خطای <strong>502 Bad Gateway</strong> مواجه می‌شوید، علت اصلی در Coolify این است:
              </p>
              <ul className="list-disc list-inside space-y-2 text-slate-300">
                <li>
                  کانتینر بکند اونیتو روی پورت <strong>۴۰۰۰</strong> گوش می‌دهد (<code className="text-indigo-300 font-mono-code">PORT=4000</code>).
                </li>
                <li>
                  اما در کولایفای، پورت پیش‌فرض سرویس‌های تازه معمولاً روی <strong>۳۰۰۰</strong> قرار دارد. وقتی ترافیک توسط ابر آروان یا Traefik به پورت ۳۰۰۰ فرستاده شود، چون برنامه‌ای آنجا نیست خطای ۵۰۲ برمی‌گردد.
                </li>
                <li>
                  <strong>اقدام لازم:</strong> در پنل Coolify، وارد سرویس <strong>Backend</strong> شوید. در منوی <strong>Configuration</strong> و فیلد <strong>Ports Exposes</strong>، عدد <strong className="text-emerald-400">4000</strong> را تایپ کرده و ذخیره (Save) و Restart نمایید.
                </li>
              </ul>
            </div>

            {/* Guide Step 2 - Separate services connection */}
            <div className="p-5 rounded-xl bg-slate-900/60 border border-slate-800">
              <h3 className="font-bold text-indigo-300 text-sm mb-2">۳. نحوه تنظیم دپلوی سرویس‌های مجزا (Separate Services) در Coolify</h3>
              <p className="text-slate-400 mb-2 leading-relaxed">
                زمانی که هر بخش به صورت یک اپلیکیشن مستقل در Coolify دپلوی شده باشد:
              </p>
              <div className="space-y-3 mt-3">
                <div className="p-3 rounded bg-slate-950 border border-slate-800">
                  <span className="font-bold text-white block mb-1">متغیرهای پیشنهادی برای سرویس Admin Panel:</span>
                  <pre className="text-indigo-300 font-mono-code text-xs">
{`BACKEND_URL=https://api.onito.ir
MONITOR_URL=https://monitor.onito.ir
MONITOR_AUTH_TOKEN=توکن-انتخابی`}
                  </pre>
                  <p className="text-[11px] text-slate-400 mt-2">
                    پروکسی سرور پنل ادمین (در مسیر <code>/backend-api</code>) این مقدار را خوانده و درخواست‌های کلاینت را بدون نیاز به CORS و با امنیت کامل به آدرس عمومی یا داخلی بکند ارسال می‌کند.
                  </p>
                </div>

                <div className="p-3 rounded bg-slate-950 border border-slate-800">
                  <span className="font-bold text-white block mb-1">متغیرهای سرویس Backend:</span>
                  <pre className="text-indigo-300 font-mono-code text-xs">
{`PORT=4000
DATABASE_URL=postgres://...
JWT_SECRET=...
REFRESH_SECRET=...
COOKIE_SECRET=...
CORS_ORIGINS=https://panel.onito.ir,https://publisher.onito.ir,https://new.onito.ir
MONITOR_URL=https://monitor.onito.ir
MONITOR_AUTH_TOKEN=توکن-انتخابی`}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Error Inspector Drawer / Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
              <div className="flex items-center gap-2.5">
                <span
                  className={`px-2.5 py-1 rounded text-xs font-black uppercase font-mono-code ${
                    selectedLog.level === "error"
                      ? "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                      : selectedLog.level === "warn"
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      : "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                  }`}
                >
                  {selectedLog.level}
                </span>
                <h3 className="text-sm font-bold text-white">جزئیات واقعه و بازرس خطای سیستمی</h3>
              </div>

              <button
                onClick={() => setSelectedLog(null)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {/* Meta Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-[11px]">
                <div>
                  <span className="text-slate-500 block">اپلیکیشن</span>
                  <span className="font-mono-code font-bold text-indigo-300">{selectedLog.app}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">زمان ثبت</span>
                  <span className="font-mono-code text-slate-300">{formatTime(selectedLog.timestamp)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">کد خطا</span>
                  <span className="font-mono-code text-slate-300">{selectedLog.code || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">ماژول/بستر</span>
                  <span className="font-mono-code text-slate-300">{selectedLog.context || "—"}</span>
                </div>
              </div>

              {/* Message */}
              <div>
                <span className="text-slate-400 font-bold block mb-1">پیام خطا:</span>
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-slate-100 font-medium leading-relaxed">
                  {selectedLog.message}
                </div>
              </div>

              {/* Request Info */}
              {selectedLog.req && (
                <div>
                  <span className="text-slate-400 font-bold block mb-1">اطلاعات درخواست HTTP:</span>
                  <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 font-mono-code text-[11px] space-y-1">
                    <div>
                      <span className="text-indigo-400 font-bold">{selectedLog.req.method}</span>{" "}
                      <span className="text-white">{selectedLog.req.url}</span>
                    </div>
                    {selectedLog.req.status && (
                      <div className="text-slate-400">
                        کد پاسخ: <span className="text-amber-400 font-bold">{selectedLog.req.status}</span>
                      </div>
                    )}
                    {selectedLog.req.ip && (
                      <div className="text-slate-500 text-[10px]">آی‌پی کلاینت: {selectedLog.req.ip}</div>
                    )}
                  </div>
                </div>
              )}

              {/* Stack Trace */}
              {selectedLog.stack && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-rose-400 font-bold">استک‌تریس خطا (Stack Trace):</span>
                    <button
                      onClick={() => copyToClipboard(selectedLog.stack!)}
                      className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? "کپی شد" : "کپی استک"}</span>
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-lg bg-slate-950 border border-rose-900/30 text-rose-300 font-mono-code text-[11px] overflow-x-auto max-h-56 leading-relaxed">
                    {selectedLog.stack}
                  </pre>
                </div>
              )}

              {/* Metadata JSON */}
              {selectedLog.meta && Object.keys(selectedLog.meta).length > 0 && (
                <div>
                  <span className="text-slate-400 font-bold block mb-1">اطلاعات تکمیلی (Metadata):</span>
                  <pre className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 font-mono-code text-[11px] text-slate-300 overflow-x-auto max-h-40 leading-relaxed">
                    {JSON.stringify(selectedLog.meta, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
