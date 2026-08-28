"use client";

import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ErrorBox } from "@/components/ui";

export default function ImportExportPage() {
  const { api } = useAuth();
  const [csv, setCsv] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function download() {
    setLoading(true); setError("");
    try {
      const result = await api.importExport.exportProducts();
      const blob = new Blob([result], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob); const a = document.createElement("a");
      a.href = url; a.download = "onito-products.csv"; a.click(); URL.revokeObjectURL(url);
    } catch (e) { setError(e instanceof Error ? e.message : "خطا در خروجی گرفتن"); }
    finally { setLoading(false); }
  }

  async function upload() {
    setLoading(true); setError(""); setMessage("");
    try { const result = await api.importExport.importProducts(csv); setMessage(`وارد شد: ${result.created} جدید، ${result.updated} ویرایش‌شده، ${result.skipped} ردشده`); }
    catch (e) { setError(e instanceof Error ? e.message : "خطا در ورود اطلاعات"); }
    finally { setLoading(false); }
  }

  return <div dir="rtl" className="mx-auto max-w-3xl space-y-6"><header><h1 className="text-2xl font-bold text-slate-900">ورود و خروجی اطلاعات</h1><p className="mt-1 text-sm text-slate-500">فایل CSV محصولات با پشتیبانی کامل از متن فارسی و UTF-8</p></header>{error ? <ErrorBox message={error} /> : null}{message ? <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div> : null}<section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-slate-900">خروجی محصولات</h2><p className="mt-1 text-sm text-slate-500">تمام محصولات به‌همراه موجودی در یک فایل UTF-8 صادر می‌شوند.</p><button type="button" onClick={download} disabled={loading} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"><Download className="h-4 w-4" />دریافت CSV</button></section><section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-slate-900">ورود محصولات</h2><p className="mt-1 text-sm text-slate-500">ستون‌های الزامی: slug، titleFa، publisherId، priceToman</p><textarea value={csv} onChange={(e) => setCsv(e.target.value)} dir="ltr" placeholder={'slug,titleFa,publisherId,priceToman\nmy-game,بازی نمونه,UUID,120000'} className="mt-4 min-h-48 w-full rounded-lg border border-slate-200 p-3 font-mono text-xs outline-none focus:border-indigo-400" /><button type="button" onClick={upload} disabled={loading || !csv.trim()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"><Upload className="h-4 w-4" />ثبت اطلاعات</button></section></div>;
}
