'use client';

import React, { useState } from 'react';
import {
  Smartphone,
  ShieldCheck,
  RefreshCw,
  Check,
  ArrowRight,
  KeyRound,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function normalizePhone(raw: string): string {
  return raw.replace(/[\s-]/g, '');
}

function isValidPhone(phone: string): boolean {
  return /^09\d{9}$/.test(phone);
}

export const AuthForm: React.FC<{ onSuccess?: () => void }> = ({ onSuccess }) => {
  const { requestOtp, loginWithOtp, registerWithOtp } = useAuth();

  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otp, setOtp] = useState('');
  const [needsRegister, setNeedsRegister] = useState(false);
  const [devCode, setDevCode] = useState<string | undefined>(undefined);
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
      const result = await requestOtp(normalized);
      setNeedsRegister(result.needsRegister);
      setDevCode(result.devCode);
      // In dev (no SMS provider) the code is returned by the API — prefill it.
      if (result.devCode) setOtp(result.devCode);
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
    if (!/^\d{6}$/.test(otp)) {
      setError('کد تایید باید ۶ رقم باشد');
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-in fade-in">
      <div className="max-w-md mx-auto">
        {/* Header Card */}
        <div className="min-w-0 bg-gradient-to-br from-[var(--cs-surface)] via-[var(--cs-surface-raised)] to-[var(--cs-surface)] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-lime-500/5 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 space-y-6">
            {/* Logo + Title */}
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-lime-600 to-green-400 text-black flex items-center justify-center font-black text-2xl shadow-xl shadow-lime-950/50">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-xl font-black text-white">
                  {needsRegister ? 'ثبت‌نام در اونیتو' : 'ورود به حساب اونیتو'}
                </h1>
                <p className="text-xs text-gray-400 mt-0.5">
                  ورود سریع با کد تایید پیامکی — بدون نیاز به رمز عبور
                </p>
              </div>
            </div>

            {/* Error */}
            {error && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold px-4 py-3 rounded-2xl flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* STEP 1: phone */}
            {step === 'phone' && (
              <form onSubmit={handleRequestCode} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-gray-300 block mb-1.5">
                    شماره موبایل
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-lime-400 absolute right-3.5 top-3.5" />
                    <input
                      type="tel"
                      dir="ltr"
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="09123456789"
                      className="w-full bg-[var(--cs-surface-deep)] border border-white/10 rounded-2xl pr-10 pl-4 py-3 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-lime-500 font-mono text-right"
                    />
                  </div>
                  <p className="text-[11px] text-gray-500 mt-1.5">
                    کد تایید به این شماره پیامک می‌شود
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-lime-600 to-green-500 hover:from-lime-500 hover:to-green-400 disabled:opacity-50 text-black font-black py-3 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-lg shadow-lime-950/40 transition-transform active:scale-[0.98]"
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                  <span>دریافت کد تایید</span>
                </button>
              </form>
            )}

            {/* STEP 2: OTP code */}
            {step === 'code' && (
              <form onSubmit={handleVerify} className="space-y-4">
                <div className="bg-[var(--cs-surface-deep)] border border-lime-500/20 rounded-2xl px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-lime-400" />
                    <span className="text-xs text-gray-300 font-mono" dir="ltr">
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
                    className="text-[11px] text-lime-400 hover:text-lime-300 font-bold"
                  >
                    تغییر شماره
                  </button>
                </div>

                {needsRegister && (
                  <div>
                    <label className="text-xs font-bold text-gray-300 block mb-1.5">
                      نام نمایشی (اختیاری)
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-lime-400 absolute right-3.5 top-3.5" />
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="مثلاً: سارا محمدی"
                        className="w-full bg-[var(--cs-surface-deep)] border border-white/10 rounded-2xl pr-10 pl-4 py-3 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-lime-500"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-bold text-gray-300 block mb-1.5">
                    کد تایید ۶ رقمی
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-lime-400 absolute right-3.5 top-3.5" />
                    <input
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••••"
                      className="w-full bg-[var(--cs-surface-deep)] border border-white/10 rounded-2xl pr-10 pl-4 py-3 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-lime-500 font-mono text-center tracking-[0.5em]"
                    />
                  </div>
                </div>

                {devCode && (
                  <div className="bg-lime-500/10 border border-lime-500/20 text-lime-300 text-[11px] font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      حالت توسعه: کد به پیامک ارسال نشد — کد نمونه{' '}
                      <span className="font-mono" dir="ltr">{devCode}</span>
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || otp.length !== 6}
                  className="w-full bg-gradient-to-r from-lime-600 to-green-500 hover:from-lime-500 hover:to-green-400 disabled:opacity-50 text-black font-black py-3 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-lg shadow-lime-950/40 transition-transform active:scale-[0.98]"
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
                  className="w-full text-center text-xs font-bold text-gray-400 hover:text-lime-300 disabled:opacity-40 disabled:cursor-not-allowed py-1"
                >
                  {countdown > 0 ? (
                    <>ارسال مجدد کد تا {countdown} ثانیه دیگر</>
                  ) : (
                    'ارسال مجدد کد تایید'
                  )}
                </button>
              </form>
            )}

            <div className="border-t border-white/5 pt-4 text-center">
              <p className="text-[11px] text-gray-500 leading-relaxed">
                با ورود به حساب، <strong className="text-gray-300">قوانین و حریم خصوصی</strong> اونیتو
                را می‌پذیرید. سفارش‌ها، اقساط و کیف پول شما با این شماره ذخیره می‌شود.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
