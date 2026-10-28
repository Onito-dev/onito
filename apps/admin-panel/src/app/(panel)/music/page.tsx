"use client";
import { MusicAudioPreview } from "@/components/music-audio-preview";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { ErrorBox, ghostBtn, inputCls, primaryBtn } from "@/components/ui";

type Suggestion = { id: string; gameSlug: string; title: string; audioUrl: string; credit: string | null; uploaded: boolean; note: string | null; duration: number; rejectionReason: string | null; author: { displayName: string } | null };
type Page = { data: Suggestion[]; totalPages: number; total: number };
const statuses = [{ value: "pending", label: "در انتظار تأیید" }, { value: "approved", label: "تأییدشده" }, { value: "rejected", label: "ردشده" }];
export default function MusicModerationPage() {
  const { api, me } = useAuth(); const [status, setStatus] = useState("pending"); const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page>({ data: [], totalPages: 0, total: 0 }); const [error, setError] = useState(""); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState("");
  const [durations, setDurations] = useState<Record<string, number>>({}); const [reasons, setReasons] = useState<Record<string, string>>({}); const [preview, setPreview] = useState(""); const revision = useRef(0);
  const canModerate = Boolean(me?.roles.some(role => ["admin", "super_admin"].includes(role)) || me?.permissions.includes("music.moderate"));
  const load = useCallback(async () => {
    if (!canModerate) { setLoading(false); return; }
    const request = ++revision.current; setLoading(true); setError("");
    try { const data = await api.request<Page>("/v1/music/moderation", {}, { status, page }); if (request === revision.current) setResult(data); }
    catch (error) { if (request === revision.current) setError((error as Error).message); }
    finally { if (request === revision.current) setLoading(false); }
  }, [api, canModerate, status, page]);
  useEffect(() => { void load(); return () => { revision.current++; }; }, [load]);
  const moderate = async (row: Suggestion, next: "approved" | "rejected") => {
    const duration = durations[row.id] || row.duration; const reason = reasons[row.id]?.trim();
    if (next === "approved" && (!Number.isInteger(duration) || duration <= 0 || duration > 86400)) { setError("مدت واقعی فایل را از پیش‌نمایش دریافت یا بر حسب ثانیه وارد کنید."); return; }
    if (next === "rejected" && (!reason || reason.length < 3)) { setError("دلیل رد پیشنهاد را در کارت آن بنویسید."); return; }
    setBusy(row.id); setError("");
    try { await api.request(`/v1/music/moderation/${encodeURIComponent(row.id)}`, { method: "PATCH", body: JSON.stringify({ status: next, ...(next === "approved" ? { duration } : { reason }) }) }); setPreview(""); await load(); }
    catch (error) { setError((error as Error).message); } finally { setBusy(""); }
  };
  if (me && !canModerate) return <ErrorBox message="دسترسی بررسی موسیقی را ندارید."/>;
  return <div className="space-y-5"><div><h1 className="text-2xl font-bold">موسیقی بردگیم</h1><p className="mt-2 text-sm text-slate-600">پیشنهادها پیش از تأیید عمومی نیستند. فایل، اعتبار منبع و مدت آن را بررسی کنید.</p></div><div className="flex flex-wrap gap-2">{statuses.map(item => <button key={item.value} disabled={Boolean(busy)} className={status === item.value ? primaryBtn : ghostBtn} onClick={() => { setStatus(item.value); setPage(1); setPreview(""); }}>{item.label}</button>)}<button className={ghostBtn} disabled={loading || Boolean(busy)} onClick={() => void load()}>تازه‌سازی</button></div>{error && <ErrorBox message={error}/>}{loading ? <p role="status">در حال دریافت پیشنهادها…</p> : result.data.length ? <div className="space-y-4">{result.data.map(row => <article className="space-y-4 rounded-xl border border-slate-200 bg-white p-5" key={row.id}><div><h2 className="text-lg font-bold">{row.title}</h2><p className="mt-1 text-sm text-slate-600">بازی: {row.gameSlug} · پیشنهاددهنده: {row.author?.displayName || "کاربر اونیتو"}</p></div>{row.credit && <p className="text-sm">منبع / سازنده: {row.credit}</p>}{row.note && <p className="whitespace-pre-wrap text-sm">{row.note}</p>}<div className="flex flex-wrap items-center gap-3">{row.uploaded ? <span className="text-sm text-slate-600">فایل آپلودشده</span> : <a className="text-sm text-violet-700 underline" href={row.audioUrl} target="_blank" rel="noopener noreferrer">منبع فایل</a>}<button className={ghostBtn} onClick={() => setPreview(preview === row.id ? "" : row.id)}>{preview === row.id ? "بستن پخش" : "شنیدن فایل"}</button></div>{preview === row.id && <MusicAudioPreview id={row.id} uploaded={row.uploaded} url={row.audioUrl} download={api.download} onDuration={value => setDurations(current => ({ ...current, [row.id]: value }))}/>}<div className="grid gap-3 sm:grid-cols-2"><label className="space-y-2 text-sm"><span>مدت واقعی فایل (ثانیه)</span><input className={inputCls} type="number" min="1" max="86400" value={durations[row.id] || row.duration || ""} onChange={event => setDurations(current => ({ ...current, [row.id]: Number(event.target.value) }))}/></label><label className="space-y-2 text-sm"><span>دلیل رد</span><input className={inputCls} maxLength={500} value={reasons[row.id] || ""} onChange={event => setReasons(current => ({ ...current, [row.id]: event.target.value }))}/></label></div>{row.rejectionReason && <p className="text-sm text-red-700">دلیل قبلی: {row.rejectionReason}</p>}<div className="flex flex-wrap gap-3"><button className={primaryBtn} disabled={Boolean(busy) || status === "approved"} onClick={() => void moderate(row, "approved")}>{busy === row.id ? "در حال ثبت…" : "تأیید و انتشار"}</button><button className={ghostBtn} disabled={Boolean(busy) || status === "rejected"} onClick={() => void moderate(row, "rejected")}>رد پیشنهاد / لغو انتشار</button></div></article>)}</div> : <p className="rounded-xl border border-dashed p-10 text-center text-slate-500">پیشنهادی با این وضعیت وجود ندارد.</p>}<div className="flex items-center justify-between"><button className={ghostBtn} disabled={page <= 1 || loading || Boolean(busy)} onClick={() => setPage(page - 1)}>قبلی</button><span className="text-sm">صفحهٔ {page.toLocaleString("fa-IR")} · {result.total.toLocaleString("fa-IR")} پیشنهاد</span><button className={ghostBtn} disabled={page >= result.totalPages || loading || Boolean(busy)} onClick={() => setPage(page + 1)}>بعدی</button></div></div>;
}
