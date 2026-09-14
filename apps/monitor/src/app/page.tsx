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
  Filter,
  Globe,
  Info,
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

export default function MonitorPage() {
  const [activeTab, setActiveTab] = useState<"logs" | "diagnostics" | "guide">("logs");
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

  const prevErrorCountRef = useRef(0);

  const fetchLogs = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (selectedApp !== "all") params.set("app", selectedApp);
      if (selectedLevel !== "all") params.set("level", selectedLevel);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      params.set("limit", "100");

      const res = await fetch(`/api/logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
        setTotal(data.total || 0);
        if (data.stats) {
          setStats(data.stats);
          if (data.stats.error > prevErrorCountRef.current) {
            // New error detected
          }
          prevErrorCountRef.current = data.stats.error;
        }
      }
    } catch {
      // Ignore poll error
    }
  }, [selectedApp, selectedLevel, searchQuery]);

  // Initial load and polling
  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    if (refreshInterval <= 0) return;
    const interval = setInterval(() => {
      void fetchLogs();
    }, refreshInterval);
    return () => clearInterval(interval);
  }, [fetchLogs, refreshInterval]);

  async function handleClearLogs() {
    if (!confirm("آیا از پاک‌سازی تمام لاگ‌های ذخیره شده اطمینان دارید؟")) return;
    try {
      await fetch("/api/logs", { method: "DELETE" });
      void fetchLogs();
    } catch {
      // Ignore
    }
  }

  function handleExportLogs() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(logs, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `onito-logs-${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  }

  async function runDiagnostics() {
    setDiagnosticsLoading(true);
    try {
      const res = await fetch("/api/diagnostics", { method: "POST" });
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

            <button
              onClick={() => fetchLogs()}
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
            <span>راهنمای متغیرهای محیطی</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto w-full px-4 lg:px-8 py-6 flex-1 flex flex-col gap-6">
        {/* KPI Stats Overview Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 flex flex-col">
            <span className="text-xs text-slate-400 font-medium">مجموع ثبت‌شده</span>
            <span className="text-2xl font-black text-white mt-1">{stats.total}</span>
            <span className="text-[10px] text-slate-500 mt-1">تمام وقایع</span>
          </div>

          <div className={`border rounded-xl p-3.5 flex flex-col transition-colors ${
            stats.error > 0
              ? "bg-rose-950/30 border-rose-700/50 shadow-lg shadow-rose-950/20 ring-1 ring-rose-500/30"
              : "bg-slate-900/70 border-slate-800"
          }`}>
            <span className="text-xs text-rose-400 font-medium flex items-center gap-1">
              <AlertOctagon className="h-3 w-3" />
              <span>خطاها (Errors)</span>
            </span>
            <span className="text-2xl font-black text-rose-400 mt-1">{stats.error}</span>
            <span className="text-[10px] text-slate-400 mt-1">نیازمند بازبینی</span>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 flex flex-col">
            <span className="text-xs text-amber-400 font-medium flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" />
              <span>هشدارها (Warn)</span>
            </span>
            <span className="text-2xl font-black text-amber-400 mt-1">{stats.warn}</span>
            <span className="text-[10px] text-slate-500 mt-1">ریکوئست‌های کند/مشکوک</span>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 flex flex-col">
            <span className="text-xs text-cyan-400 font-medium flex items-center gap-1">
              <Info className="h-3 w-3" />
              <span>اطلاعیه‌ها (Info)</span>
            </span>
            <span className="text-2xl font-black text-cyan-400 mt-1">{stats.info}</span>
            <span className="text-[10px] text-slate-500 mt-1">رویدادهای سیستم</span>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 flex flex-col">
            <span className="text-xs text-purple-400 font-medium flex items-center gap-1">
              <Globe className="h-3 w-3" />
              <span>ترافیک HTTP</span>
            </span>
            <span className="text-2xl font-black text-purple-400 mt-1">{stats.http}</span>
            <span className="text-[10px] text-slate-500 mt-1">درخواست‌های وب</span>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 flex flex-col">
            <span className="text-xs text-emerald-400 font-medium flex items-center gap-1">
              <Server className="h-3 w-3" />
              <span>وضعیت سرویس‌ها</span>
            </span>
            <div className="flex items-center gap-1.5 mt-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="text-xs font-bold text-emerald-400">عملیاتی (Live)</span>
            </div>
            <span className="text-[10px] text-slate-500 mt-1">مانیتورینگ فعال</span>
          </div>
        </div>

        {/* TAB 1: LIVE LOGS */}
        {activeTab === "logs" && (
          <div className="flex flex-col gap-4 flex-1">
            {/* Filter Controls Bar */}
            <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-3.5 flex flex-col md:flex-row gap-3 items-center justify-between">
              {/* Search Bar */}
              <div className="relative w-full md:w-80">
                <Search className="absolute right-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  placeholder="جستجو در پیام، استک، آدرس URL یا کد خطا..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-lg pr-9 pl-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>

              {/* Filter Chips */}
              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
                {/* App Filter */}
                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs">
                  <span className="px-2 text-slate-500 text-[11px]">اپ:</span>
                  {(["all", "backend", "admin-panel", "publisher-panel", "storefront"] as const).map((app) => (
                    <button
                      key={app}
                      onClick={() => setSelectedApp(app)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-all ${
                        selectedApp === app
                          ? "bg-indigo-600 text-white font-bold"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {app === "all" ? "همه" : app}
                    </button>
                  ))}
                </div>

                {/* Level Filter */}
                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs">
                  <span className="px-2 text-slate-500 text-[11px]">سطح:</span>
                  {(["all", "error", "warn", "info", "http"] as const).map((lvl) => (
                    <button
                      key={lvl}
                      onClick={() => setSelectedLevel(lvl)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium uppercase transition-all ${
                        selectedLevel === lvl
                          ? lvl === "error"
                            ? "bg-rose-600 text-white font-bold"
                            : lvl === "warn"
                            ? "bg-amber-600 text-white font-bold"
                            : "bg-indigo-600 text-white font-bold"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {lvl === "all" ? "همه" : lvl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Logs List / Table */}
            <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden flex-1 flex flex-col">
              <div className="overflow-x-auto flex-1">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 font-semibold select-none">
                    <tr>
                      <th className="py-2.5 px-4 w-24">زمان</th>
                      <th className="py-2.5 px-3 w-28">اپلیکیشن</th>
                      <th className="py-2.5 px-3 w-20">سطح</th>
                      <th className="py-2.5 px-3">پیام / رویداد</th>
                      <th className="py-2.5 px-3 w-40 text-left">متد و مسیر</th>
                      <th className="py-2.5 px-3 w-16 text-center">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {logs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-16 text-center text-slate-500">
                          <Info className="h-8 w-8 mx-auto mb-2 text-slate-600" />
                          <p className="text-sm font-medium">هیچ لاگی با فیلترهای انتخابی یافت نشد</p>
                          <p className="text-xs mt-1">با ارسال ریکوئست از برنامه‌ها یا تغییر فیلتر، وقایع نمایش داده خواهند شد.</p>
                        </td>
                      </tr>
                    ) : (
                      logs.map((log) => {
                        const isError = log.level === "error";
                        const isWarn = log.level === "warn";
                        const isHttp = log.level === "http";

                        return (
                          <tr
                            key={log.id}
                            onClick={() => setSelectedLog(log)}
                            className={`cursor-pointer transition-colors ${
                              isError
                                ? "bg-rose-950/15 hover:bg-rose-950/30"
                                : isWarn
                                ? "bg-amber-950/10 hover:bg-amber-950/20"
                                : "hover:bg-slate-800/40"
                            }`}
                          >
                            <td className="py-2.5 px-4 text-slate-400 font-mono-code text-[11px] whitespace-nowrap">
                              {formatTime(log.timestamp)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-800 text-indigo-300 border border-slate-700/60 font-mono-code">
                                {log.app}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black uppercase font-mono-code ${
                                  isError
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
                            </td>
                            <td className="py-2.5 px-3 text-slate-200">
                              <div className="flex items-center gap-1.5 line-clamp-1">
                                {log.context && (
                                  <span className="text-[11px] font-mono-code text-slate-500">[{log.context}]</span>
                                )}
                                <span className={isError ? "text-rose-300 font-semibold" : ""}>{log.message}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-left font-mono-code text-[11px] text-slate-400 whitespace-nowrap">
                              {log.req?.method ? (
                                <span className="flex items-center gap-1.5 justify-end">
                                  <span className="font-bold text-slate-300">{log.req.method}</span>
                                  <span className="truncate max-w-[120px] text-slate-400">{log.req.url}</span>
                                  {log.req.status && (
                                    <span
                                      className={`px-1 rounded text-[10px] ${
                                        log.req.status >= 500
                                          ? "text-rose-400 bg-rose-950"
                                          : log.req.status >= 400
                                          ? "text-amber-400 bg-amber-950"
                                          : "text-emerald-400 bg-emerald-950"
                                      }`}
                                    >
                                      {log.req.status}
                                    </span>
                                  )}
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedLog(log);
                                }}
                                className="px-2 py-1 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                              >
                                جزئیات
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: DIAGNOSTICS */}
        {activeTab === "diagnostics" && (
          <div className="flex flex-col gap-6">
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-indigo-400" />
                  <span>ابزار عیب‌یابی خودکار اتصال و هدرهای CORS</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  این ابزار به صورت زنده دامنه‌های اصلی (<code className="text-indigo-300">api.onito.ir</code> و{" "}
                  <code className="text-indigo-300">panel.onito.ir</code>)، دسترسی متقابل CORS و ارتباط شبکه داخلی با بکند را بررسی می‌کند.
                </p>
              </div>

              <button
                onClick={runDiagnostics}
                disabled={diagnosticsLoading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-4 w-4 ${diagnosticsLoading ? "animate-spin" : ""}`} />
                <span>اجرای تست مجدد اتصال</span>
              </button>
            </div>

            {/* Diagnostic Results Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {diagnosticResults.map((item) => {
                const isSuccess = item.status === "success";
                const isError = item.status === "error";
                const isWarning = item.status === "warning";

                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-4.5 flex flex-col justify-between transition-all ${
                      isSuccess
                        ? "bg-emerald-950/15 border-emerald-800/40"
                        : isError
                        ? "bg-rose-950/20 border-rose-700/50"
                        : "bg-amber-950/15 border-amber-800/40"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {isSuccess ? (
                            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                          ) : isError ? (
                            <AlertOctagon className="h-5 w-5 text-rose-400 shrink-0" />
                          ) : (
                            <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
                          )}
                          <h3 className="text-sm font-bold text-white">{item.name}</h3>
                        </div>

                        <span className="font-mono-code text-[11px] text-slate-400">
                          {item.latencyMs}ms
                        </span>
                      </div>

                      <div className="mt-2 text-xs font-mono-code text-slate-400 bg-slate-950/60 p-2 rounded-lg border border-slate-800/60 break-all">
                        {item.target}
                      </div>

                      <p className="mt-2.5 text-xs text-slate-200 leading-relaxed font-medium">
                        {item.message}
                      </p>

                      {item.recommendation && (
                        <div className="mt-3 p-3 rounded-lg bg-slate-950/80 border border-indigo-500/20 text-xs text-indigo-300 flex flex-col gap-1">
                          <span className="font-bold text-white flex items-center gap-1">
                            <Info className="h-3.5 w-3.5 text-indigo-400" />
                            <span>راهکار رفع مشکل:</span>
                          </span>
                          <span>{item.recommendation}</span>
                        </div>
                      )}
                    </div>

                    {item.details && (
                      <div className="mt-3 pt-2 border-t border-slate-800/60 text-[11px] text-slate-400">
                        <details className="cursor-pointer">
                          <summary className="hover:text-slate-200 font-medium">مشاهده جزئیات فنی</summary>
                          <pre className="mt-2 p-2 rounded bg-slate-950 text-slate-300 overflow-x-auto text-[10px] font-mono-code">
                            {JSON.stringify(item.details, null, 2)}
                          </pre>
                        </details>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: CONFIG & ENV GUIDE */}
        {activeTab === "guide" && (
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 flex flex-col gap-6 text-xs text-slate-300 leading-relaxed">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Info className="h-5 w-5 text-indigo-400" />
                <span>راهنمای پیکربندی متغیرهای محیطی در سرور اصلی</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                علت خطای اتصال سرور در <code className="text-indigo-300">panel.onito.ir</code> به عدم تنظیم یا تداخل مقادیر زیر بازمی‌گردد:
              </p>
            </div>

            {/* Guide Step 1 */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
              <h3 className="font-bold text-indigo-300 text-sm mb-2">۱. تنظیم CORS در کانتینر بکند (api.onito.ir)</h3>
              <p className="text-slate-400 mb-3">
                در فایل <code className="text-white">.env</code> یا در متغیرهای سرور Coolify برای سرویس <code className="text-white">backend</code>، حتماً مقدار <code className="text-indigo-400 font-bold">CORS_ORIGINS</code> را با آدرس پنل تنظیم کنید:
              </p>
              <div className="relative">
                <pre className="p-3 rounded-lg bg-slate-900 text-emerald-400 font-mono-code text-xs overflow-x-auto">
{`CORS_ORIGINS=https://new.onito.ir,https://panel.onito.ir,https://admin.onito.ir,https://publisher.onito.ir`}
                </pre>
              </div>
            </div>

            {/* Guide Step 2 */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
              <h3 className="font-bold text-indigo-300 text-sm mb-2">۲. روش ارتباط پنل مدیریت با بکند (پروکسی داخلی یا API مستقیم)</h3>
              <p className="text-slate-400 mb-2">
                پنل ادمین دارای دو روش برای برقراری ارتباط است:
              </p>
              <ul className="list-disc list-inside space-y-2 text-slate-300">
                <li>
                  <strong className="text-white">روش الف (پیشنهادی - بدون نیاز به CORS):</strong> متغیر <code className="text-indigo-400 font-mono-code">NEXT_PUBLIC_API_URL</code> را خالی بگذارید تا درخواست‌ها از طریق مسیر پروکسی سرور پنل (<code className="text-white font-mono-code">/backend-api</code>) به بکند فوروارد شوند. فقط کافیست متغیر زیر را در سرویس ادمین پنل ست کنید:
                  <div className="mt-2">
                    <pre className="p-2 rounded bg-slate-900 text-emerald-400 font-mono-code text-xs">
{`BACKEND_INTERNAL_URL=http://backend:4000`}
                    </pre>
                  </div>
                </li>
                <li>
                  <strong className="text-white">روش ب (اتصال مستقیم مرورگر به بکند):</strong> در این صورت باید در زمان <strong>Build Time</strong> متغیر زیر تعریف شده باشد:
                  <div className="mt-2">
                    <pre className="p-2 rounded bg-slate-900 text-emerald-400 font-mono-code text-xs">
{`NEXT_PUBLIC_API_URL=https://api.onito.ir/api`}
                    </pre>
                  </div>
                  <span className="text-rose-400 text-[11px] block mt-1">
                    * توجه مهم: دقت فرمایید که حتماً پسوند <code className="font-bold">/api</code> در انتها وجود داشته باشد، زیرا مسیرهای بکند با <code className="font-bold">/api/v1/...</code> آغاز می‌شوند.
                  </span>
                </li>
              </ul>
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
                <h3 className="text-sm font-bold text-white">جزئیات کامل واقعه و بازرس خطا</h3>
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
                <span className="text-slate-400 font-bold block mb-1">پیام:</span>
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-slate-100 font-medium">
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
                    <span className="text-rose-400 font-bold">استک‌تریس کامل خطا (Stack Trace):</span>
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

              {/* Additional Meta / Details */}
              {selectedLog.meta && Object.keys(selectedLog.meta).length > 0 && (
                <div>
                  <span className="text-slate-400 font-bold block mb-1">داده‌های جانبی (Metadata):</span>
                  <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 font-mono-code text-[11px] overflow-x-auto max-h-48">
                    {JSON.stringify(selectedLog.meta, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-slate-800 bg-slate-950/60 flex justify-end">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
