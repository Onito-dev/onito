'use client';

import React, { useId, useState } from 'react';
import {
  Smartphone,
  ShieldCheck,
  RefreshCw,
  Check,
  ArrowRight,
  KeyRound,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/**
 * Mirrors `normalizeIranianPhone` in @onito/shared-types (the storefront does
 * not depend on that package, so the few lines are duplicated rather than
 * pulling zod into the browser bundle): Persian/Arabic-Indic digits become
 * ASCII, separators are dropped, `+98`/`98` prefixes collapse to a leading 0.
 */
function normalizePhone(raw: string): string {
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  let phone = raw
    .trim()
    .replace(/[۰-۹]/g, (d) => String(persian.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)))
    .replace(/[\s\-().+]/g, '');

  if (phone.startsWith('0098')) phone = phone.slice(4);
  else if (phone.startsWith('98') && phone.length === 12) phone = phone.slice(2);
  if (phone.length === 10 && phone.startsWith('9')) phone = `0${phone}`;

  return phone;
}

/**
 * The sms-gateway issues 5-digit codes — keep this in sync with `OTP_LENGTH`
 * in @onito/shared-types. The API itself accepts the gateway's wider 4–12
 * digit contract; this is the length the UI expects and displays.
 */
const OTP_LENGTH = 5;

function isValidPhone(phone: string): boolean {
  return /^09\d{9}$/.test(phone);
}

export const AuthForm: React.FC<{ onSuccess?: () => void; loginOnly?: boolean }> = ({ onSuccess, loginOnly = false }) => {
  const { login, requestOtp, loginWithOtp, registerWithOtp } = useAuth();
  const phoneInputId = useId();
  const otpInputId = useId();

  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [passwordMode, setPasswordMode] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [otp, setOtp] = useState('');
  const [needsRegister, setNeedsRegister] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);

  const startCountdown = () => {
    setCountdown(60);
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizePhone(phone);
    if (!isValidPhone(normalized)) {
      setError('شماره موبایل معتبر نیست (مثال: 09123456789)');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      if (passwordMode) {
        if (!password) { setError('رمز عبور را وارد کنید.'); return; }
        await login(normalized, password);
        onSuccess?.();
        return;
      }
      const result = await requestOtp(normalized);
      if (loginOnly && result.needsRegister) {
        setError('برای ورود در زمان به‌روزرسانی، از شمارهٔ حساب موجود خود استفاده کنید.');
        return;
      }
      setNeedsRegister(result.needsRegister);
      setOtp('');
      setStep('code');
      startCountdown();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ارسال کد تایید ناموفق بود');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.length !== OTP_LENGTH || !/^\d+$/.test(otp)) {
      setError('کد تایید باید ۵ رقم باشد');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      if (needsRegister) {
        await registerWithOtp(normalizePhone(phone), otp, displayName || undefined);
      } else {
        await loginWithOtp(normalizePhone(phone), otp);
      }
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ورود ناموفق بود');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div data-store-page="AuthForm" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-in fade-in">
      <div className="max-w-md mx-auto">
        {/* Header Card */}
        <div data-store-ui="panel" className="min-w-0 bg-[var(--cs-surface)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 space-y-6">
            {/* Logo + Title */}
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-violet-600 to-purple-500 text-white flex items-center justify-center font-black text-2xl shadow-xl shadow-violet-600/25">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-xl font-black text-[var(--cs-text)]">
                  {needsRegister ? 'ثبت‌نام در اونیتو' : 'ورود به حساب اونیتو'}
                </h1>
                <p className="text-xs text-[var(--cs-text-muted)] mt-0.5">
                  {passwordMode ? 'ورود با شماره موبایل و رمز عبور' : 'ورود سریع با کد تایید پیامکی'}
                </p>
              </div>
            </div>

            {/* Error */}
            {error && (
              <div role="alert" className="bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold px-4 py-3 rounded-2xl flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* STEP 1: phone */}
            {step === 'phone' && (
              <form onSubmit={handleRequestCode} className="space-y-4">
                <div>
                  <label htmlFor={phoneInputId} className="text-xs font-bold text-[var(--cs-text)] block mb-1.5">
                    شماره موبایل
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-purple-600 dark:text-purple-400 absolute right-3.5 top-3.5" />
                    <input
                      id={phoneInputId}
                      type="tel"
                      autoComplete="tel"
                      dir="ltr"
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="09123456789"
                      className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-2xl pr-10 pl-4 py-3 text-sm text-[var(--cs-text)] placeholder:text-[var(--cs-text-muted)] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 font-mono text-right shadow-xs"
                    />
                  </div>
                  <p className="text-[11px] text-[var(--cs-text-muted)] mt-1.5">
                    {passwordMode ? 'شمارهٔ حساب خود را وارد کنید.' : 'کد تایید به این شماره پیامک می‌شود'}
                  </p>
                </div>

                {passwordMode && <div>
                  <label htmlFor="store-password" className="block mb-1.5 text-sm font-bold">رمز عبور</label>
                  <input id="store-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" dir="ltr" value={password} onChange={e => setPassword(e.target.value)} className="w-full rounded-2xl border border-[var(--cn-200)] bg-[var(--cs-surface-raised)] p-3 text-[var(--cs-text)]" />
                  <button type="button" className="min-h-11 text-sm" aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)}>{showPassword ? 'پنهان کردن رمز' : 'نمایش رمز'}</button>
                </div>}
                <button data-store-ui="primary"
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 disabled:opacity-50 text-white font-black py-3 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-lg shadow-violet-600/25 transition-transform active:scale-[0.98]"
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                  <span>{passwordMode ? 'ورود با رمز عبور' : 'دریافت کد تایید'}</span>
                </button>
              </form>
            )}

            <button type="button" disabled={loading} className="min-h-11 text-sm font-bold text-violet-600 dark:text-violet-300" onClick={() => { setPasswordMode(v => !v); setStep('phone'); setOtp(''); setPassword(''); setShowPassword(false); setError(null); }}>{passwordMode ? 'ورود با کد پیامکی' : loginOnly ? 'ورود با رمز عبور' : 'ناشر هستید؟ ورود با رمز عبور'}</button>

            {/* STEP 2: OTP code */}
            {step === 'code' && (
              <form onSubmit={handleVerify} className="space-y-4">
                <div className="bg-[var(--cs-surface-raised)] border border-violet-500/30 rounded-2xl px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                    <span className="text-xs text-[var(--cs-text)] font-mono font-bold" dir="ltr">
                      {normalizePhone(phone)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('phone');
                      setOtp('');
                      setError(null);
                    }}
                    className="text-[11px] text-violet-600 dark:text-violet-400 hover:underline font-bold"
                  >
                    تغییر شماره
                  </button>
                </div>

                {needsRegister && (
                  <div>
                    <label className="text-xs font-bold text-[var(--cs-text)] block mb-1.5">
                      نام نمایشی (اختیاری)
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-violet-600 dark:text-violet-400 absolute right-3.5 top-3.5" />
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="مثلاً: سارا محمدی"
                        className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-2xl pr-10 pl-4 py-3 text-sm text-[var(--cs-text)] placeholder:text-[var(--cs-text-muted)] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 shadow-xs"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor={otpInputId} className="text-xs font-bold text-[var(--cs-text)] block mb-1.5">
                    کد تایید ۵ رقمی
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-violet-600 dark:text-violet-400 absolute right-3.5 top-3.5" />
                    <input
                      id={otpInputId}
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={OTP_LENGTH}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="•••••"
                      className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-2xl pr-10 pl-4 py-3 text-sm text-[var(--cs-text)] placeholder:text-[var(--cs-text-muted)] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 font-mono text-center tracking-[0.5em] shadow-xs"
                    />
                  </div>
                </div>

                <button data-store-ui="primary"
                  type="submit"
                  disabled={loading || otp.length !== OTP_LENGTH}
                  className="w-full bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 disabled:opacity-50 text-white font-black py-3 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-lg shadow-violet-600/25 transition-transform active:scale-[0.98]"
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>
                    {needsRegister ? 'ثبت‌نام و ورود' : 'ورود به حساب'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleRequestCode}
                  disabled={countdown > 0 || loading}
                  className="w-full text-center text-xs font-bold text-[var(--cs-text-muted)] hover:text-violet-600 dark:hover:text-violet-300 disabled:opacity-40 disabled:cursor-not-allowed py-1 transition-colors"
                >
                  {countdown > 0 ? (
                    <>ارسال مجدد کد تا {countdown} ثانیه دیگر</>
                  ) : (
                    'ارسال مجدد کد تایید'
                  )}
                </button>
              </form>
            )}

            <div className="border-t border-[var(--cn-200)]/60 dark:border-white/5 pt-4 text-center">
              <p className="text-[11px] text-[var(--cs-text-muted)] leading-relaxed">
                با ورود به حساب، <strong className="text-[var(--cs-text)]">قوانین و حریم خصوصی</strong> اونیتو
                را می‌پذیرید. سفارش‌ها، اقساط و کیف پول شما با این شماره ذخیره می‌شود.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
