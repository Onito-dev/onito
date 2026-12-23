'use client';

import Link from '../community-link';
import { useState, type FormEvent } from 'react';
import { Database, Download, RefreshCw, Upload } from 'lucide-react';
import { date, fa, post, request } from '@/community/lib/client';
import { WorldAdmin } from './world-admin';
import { Title } from './sections';
import { ErrorBox, Field, State, useResource } from './ui';
import styles from './integrations.module.css';

type SyncResult = { current?:boolean; total: number; matched: number };
type BggStatus = {
  configured: boolean;
  linked: number;
  rated: number;
  lastAttempt: string | null;
  lastSuccess: string | null;
  source: 'upload' | 'download' | null;
  total: number | null;
  matched: number | null;
  error: string | null;
};

export function BggIntegration({ canImport,canPublish,unified }: { unified?:boolean; canImport: boolean;canPublish:boolean }) {
  const status = useResource<BggStatus>('bgg');
  const [busy, setBusy] = useState<'download' | 'upload' | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const data = status.data;

  async function sync(mode: 'download' | 'upload') {
    if (mode === 'upload' && !file) return;
    setBusy(mode);
    setError(null);
    setResult(null);
    try {
      const updated = mode === 'download' ? await post<SyncResult>('bgg/download', {}) :
        await request<SyncResult>('bgg/upload', {
          method: 'POST', body: file, headers: { 'Content-Type': 'application/vnd.onito.bgg-ranks' },
        });
      setResult(updated);
    } catch (error) {
      setError(error as Error);
    } finally {
      await status.reload();
      setBusy(null);
    }
  }

  return <>
    <Title title={unified?'بانک جهانی بازی‌ها':'بانک جهانی و هوش مصنوعی'} description="مدیریت رتبه، امتیاز و تعداد رأی‌های BoardGameGeek و تولید محتوای فارسی برای فهرست جهان.">
      <div className="actions">
        {canImport && <Link className="button" href="/games/import">جست‌وجو و ورود بازی‌ها</Link>}
        <button onClick={status.reload} disabled={status.loading || Boolean(busy)}><RefreshCw size={17}/> تازه‌سازی وضعیت</button>
      </div>
    </Title>
    <State {...status} retry={status.reload}>
      {data && <>
        <div className={styles.metrics}>
          <article className="stat-card"><p>شناسه‌های متصل</p><strong className="stat-number">{fa(data.linked)}</strong></article>
          <article className="stat-card"><p>شناسه‌های دارای آمار</p><strong className="stat-number">{fa(data.rated)}</strong></article>
          <article className="stat-card"><p>آخرین ورود موفق</p><strong>{data.lastSuccess ? date(data.lastSuccess) : 'هنوز اجرا نشده'}</strong></article>
        </div>
        <div className={styles.forms}>
          <section className="card">
            <div className="card-title"><h2><Database size={19}/> دریافت از GitHub</h2><span className={`badge${data.configured ? ' green' : ''}`}>{data.configured ? 'تنظیم شده' : 'نیاز به تنظیم سرور'}</span></div>
            <dl className="info-list">
              <div><dt>آخرین تلاش</dt><dd>{data.lastAttempt ? date(data.lastAttempt) : '—'}</dd></div>
              <div><dt>منبع آخرین ثبت</dt><dd>{data.source === 'download' ? 'آرشیو GitHub' : data.source === 'upload' ? 'بارگذاری فایل' : '—'}</dd></div>
              <div><dt>تطبیق در آخرین اجرا</dt><dd>{fa(data.matched)} از {fa(data.total)} ردیف فایل</dd></div>
            </dl>
            {!data.configured && <p className="muted">مدیر سرور می‌تواند <bdi>BGG_API_TOKEN</bdi> را در بک‌اند مرکزی تنظیم کند.</p>}
            <button className="primary" onClick={() => void sync('download')} disabled={!data.configured || Boolean(busy)}>
              <Download size={17}/>{busy === 'download' ? 'در حال دریافت…' : 'دریافت دستی رتبه‌ها'}
            </button>
          </section>
          <form className="card" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void sync('upload'); }}>
            <h2>بارگذاری فایل رتبه‌بندی</h2>
            <Field label="فایل رسمی BGG" hint="CSV یا ZIP تا ۲۴ مگابایت">
              <input type="file" required accept=".csv,.zip" onChange={event => setFile(event.target.files?.[0] || null)} disabled={Boolean(busy)}/>
            </Field>
            <div className="actions">
              <button type="submit" disabled={!file || file.size > 24 * 1024 * 1024 || Boolean(busy)}><Upload size={17}/>{busy === 'upload' ? 'در حال پردازش…' : 'ثبت آمار فایل'}</button>
              <a className="text-link" href="https://boardgamegeek.com/data_dumps/bg_ranks" target="_blank" rel="noreferrer">صفحهٔ فایل BGG</a>
            </div>
            {file && file.size > 24 * 1024 * 1024 && <ErrorBox error="اندازهٔ فایل از ۲۴ مگابایت بیشتر است."/>}
          </form>
        </div>
        <ErrorBox error={error || data.error}/>
        <WorldAdmin view={unified?'catalog':'all'} canPublish={canPublish}/>
        {result && <p className="message success" role="status">{result.current?'نسخهٔ امروز قبلاً دریافت شده است.':<>فهرست آمادهٔ جست‌وجو است. آمار {fa(result.matched)} بازی موجود به‌روزرسانی شد.</>}</p>}
      </>}
    </State>
  </>;
}
