'use client';
import { useEffect, useState } from 'react';
import { OnitoApiError } from '@onito/api-client';
import { useAuth } from '@/context/AuthContext';
import { ErrorBox } from '@/components/ui';

export default function DigipaySettingsCard() {
  const { api } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [percent, setPercent] = useState('0');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let alive = true;
    api.content.settings.get('digipay').then(row => {
      if (!alive) return;
      const value = row.value as { enabled?: boolean; priceIncreasePercent?: number };
      setEnabled(value.enabled === true); setPercent(String(value.priceIncreasePercent ?? 0));
    }).catch(err => { if (alive && (!(err instanceof OnitoApiError) || err.status !== 404)) setError(err instanceof Error ? err.message : 'دریافت تنظیمات ناموفق بود.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [api]);
  async function save() {
    const priceIncreasePercent = Number(percent);
    if (percent.trim() === '' || !Number.isFinite(priceIncreasePercent) || priceIncreasePercent < 0 || priceIncreasePercent > 100 || Math.abs(priceIncreasePercent * 100 - Math.round(priceIncreasePercent * 100)) > 1e-8) { setError('درصد باید بین صفر تا صد و حداکثر دو رقم اعشار باشد.'); return; }
    setBusy(true); setError(''); setSaved(false);
    try { await api.content.settings.set('digipay', { enabled, priceIncreasePercent }); setSaved(true); }
    catch (err) { setError(err instanceof Error ? err.message : 'ذخیره تنظیمات ناموفق بود.'); }
    finally { setBusy(false); }
  }
  return <section className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-white p-5">
    <h2 className="font-bold text-slate-900">درگاه یکپارچه دیجی‌پی</h2>
    <p className="text-sm leading-7 text-slate-600">مشتری بین کارت‌به‌کارت، ترب‌پی و دیجی‌پی انتخاب می‌کند. افزایش قیمت روی کالاها و افزودنی‌ها پس از تخفیف اعمال می‌شود و شامل ارسال نیست. نمایش درگاه نیازمند تنظیم اطلاعات اتصال در سرور است.</p>
    {loading ? <p role="status">در حال دریافت تنظیمات…</p> : <>
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={enabled} onChange={e => { setEnabled(e.target.checked); setSaved(false); }} />فعال بودن دیجی‌پی</label>
      <label className="block text-sm font-medium" htmlFor="digipay-percent">درصد افزایش قیمت دیجی‌پی</label>
      <input id="digipay-percent" className="min-h-11 w-full rounded-lg border border-slate-300 px-3 focus:ring-2 focus:ring-indigo-500" dir="ltr" type="number" min="0" max="100" step="0.01" value={percent} onChange={e => { setPercent(e.target.value); setSaved(false); }} />
      <p className="text-sm text-slate-500">مثلاً با ۵٪، قیمت کالای یک میلیون تومانی پس از تخفیف، در دیجی‌پی ۱٬۰۵۰٬۰۰۰ تومان می‌شود. مقدار صفر یعنی قیمت یکسان.</p>
      <button type="button" disabled={busy || !!error && loading} onClick={() => void save()} className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:opacity-60">{busy ? 'در حال ذخیره…' : 'ذخیره تنظیمات دیجی‌پی'}</button>
    </>}
    {error && <ErrorBox message={error} />}{saved && <p role="status" className="text-sm text-emerald-700">تنظیمات دیجی‌پی ذخیره شد.</p>}
  </section>;
}
