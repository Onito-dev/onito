'use client';
import { useCallback, useEffect, useState } from 'react';
import { Check, Clock3, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { StorefrontLink as Link } from '@/app/design-preview/live/storefront-navigation';
import AccountPreview from '@/app/design-preview/account/account-preview';
import { formatToman } from '../lib/utils';
import s from '@/app/design-preview/commerce/commerce.module.css';

export default function GatewayPaymentResult({ orderId, gateway = 'torob-pay' }: { orderId?: string; gateway?: 'torob-pay' | 'digipay' }) {
  const gatewayName = gateway === 'digipay' ? 'دیجی‌پی' : 'ترب‌پی';
  const { tokens, isAuthenticated, loading: authLoading } = useAuth();
  const [purchase, setPurchase] = useState<{ status: string; amountToman: number } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const headers = { Authorization: `Bearer ${tokens?.accessToken ?? ''}` };
  const check = useCallback(async (signal?: AbortSignal) => {
    if (!orderId || !tokens?.accessToken) return;
    setBusy(true); setError('');
    try {
      const res = await fetch(`/api/payments/${gateway}/${orderId}/status`, { headers: { Authorization: `Bearer ${tokens.accessToken}` }, signal });
      const result = await res.json();
      if (!res.ok || !result.success) throw new Error(result.message || 'بررسی وضعیت پرداخت ناموفق بود.');
      if (!signal?.aborted) setPurchase(result.data);
    } catch (err) { if (!signal?.aborted) setError(err instanceof Error ? err.message : 'ارتباط با سرور برقرار نشد.'); }
    finally { if (!signal?.aborted) setBusy(false); }
  }, [orderId, tokens?.accessToken, gateway]);
  useEffect(() => {
    const controller = new AbortController();
    void check(controller.signal);
    return () => controller.abort();
  }, [check]);
  useEffect(() => {
    if (!['pending','verifying'].includes(purchase?.status ?? '')) return;
    const controller = new AbortController();
    const timer = setTimeout(() => { void check(controller.signal); }, 10000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [purchase, check]);
  async function resume() {
    if (!orderId || busy) return;
    setBusy(true); setError('');
    try {
      const res = await fetch(`/api/payments/${gateway}/${orderId}/start`, { method: 'POST', headers });
      const result = await res.json();
      if (!res.ok || !result.data?.paymentPageUrl) throw new Error(result.data?.error || result.message || 'ادامه پرداخت ممکن نیست.');
      window.location.assign(result.data.paymentPageUrl);
    } catch (err) { setError(err instanceof Error ? err.message : 'ارتباط با سرور برقرار نشد.'); }
    finally { setBusy(false); }
  }
  const paid = ['paid', 'settled'].includes(purchase?.status ?? '');
  const failed = ['reverted', 'cancelled', 'failed'].includes(purchase?.status ?? '');
  const refundState = ['refund_pending','refunded'].includes(purchase?.status ?? '');
  const uncertain = purchase?.status === 'initiation_unknown';
  if (!authLoading && !isAuthenticated) return <AccountPreview mode="login" />;
  return <main className={`${s.main} ${s.flow}`} dir="rtl"><section className={`${s.panel} ${s.result}`}>
    {paid ? <Check size={36} aria-hidden="true" /> : failed ? <X size={36} aria-hidden="true" /> : <Clock3 size={36} aria-hidden="true" />}
    <h1>{refundState ? purchase?.status === 'refunded' ? 'وجه سفارش مسترد شد' : 'استرداد وجه در حال بررسی است' : paid ? `پرداخت ${gatewayName} تأیید شد` : failed ? `پرداخت ${gatewayName} تکمیل نشد` : uncertain ? 'پرداخت نیاز به بررسی دارد' : `بررسی پرداخت ${gatewayName}`}</h1>
    <p role="status" aria-live="polite">{refundState ? 'وضعیت نهایی استرداد را در سفارش‌های خود پیگیری کنید.' : paid ? 'پرداخت شما در سرور تأیید شده است. مراحل آماده‌سازی و تحویل را در سفارش‌های خود پیگیری کنید.' : failed ? `پرداخت سفارش تکمیل نشد. بازگشت وجه احتمالی را از ${gatewayName} پیگیری کنید.` : uncertain ? 'پاسخ شروع پرداخت قطعی نیست. برای بررسی این سفارش با پشتیبانی تماس بگیرید.' : !orderId ? 'اطلاعات بازگشت درگاه کامل نیست. وضعیت سفارش را در سفارش‌های خود بررسی کنید.' : `نتیجه پرداخت از ${gatewayName} بررسی می‌شود. تا مشخص شدن نتیجه، پرداخت دیگری انجام ندهید.`}</p>
    {purchase && <p>مبلغ کل سفارش: <strong>{formatToman(Number(purchase.amountToman))}</strong></p>}
    {error && <p role="alert" className={s.errorText}>{error}</p>}
    {orderId && !paid && !failed && <button type="button" className={s.primary} disabled={busy || authLoading} onClick={() => void check()}>{busy ? 'در حال بررسی…' : 'بررسی مجدد وضعیت'}</button>}
    {['created', 'pending'].includes(purchase?.status ?? '') && <button type="button" className={s.textButton} disabled={busy} onClick={() => void resume()}>ادامه در درگاه {gatewayName}</button>}
    <Link className={s.textButton} href={orderId && !failed ? `/orders/${orderId}` : '/orders'}>مشاهده و پیگیری سفارش</Link>
    {failed && <Link className={s.textButton} href="/shop">بازگشت به فروشگاه</Link>}
  </section></main>;
}
