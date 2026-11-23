'use client';

import { useEffect, useState } from 'react';
import { AuthForm } from '@/src/components/AuthForm';
import { readStoredAccessToken, useAuth } from '@/src/context/AuthContext';

interface TelegramAccount {
  firstName: string;
  username?: string;
  telegramId: number;
}

async function linkRequest(code: string, action: 'preview' | 'confirm', token?: string, signal?: AbortSignal) {
  return fetch('/api/auth/telegram-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ code, action }),
    signal,
  });
}

export default function TelegramLinkPage() {
  const { loading, user, tokens, isDemo, refreshSession } = useAuth();
  const [code, setCode] = useState('');
  const [telegram, setTelegram] = useState<TelegramAccount | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [linked, setLinked] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    const value = window.location.hash.slice(1);
    if (!/^[\w-]{43}$/.test(value)) {
      setError('این صفحه را از دکمهٔ اتصال حساب در ربات باز کنید.');
      return;
    }
    setCode(value);
    void linkRequest(value, 'preview', undefined, request.signal).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setTelegram(data);
    }).catch((error: unknown) => {
      if (!request.signal.aborted) {
        setError(error instanceof Error ? error.message : 'بررسی لینک اتصال ممکن نشد.');
      }
    });
    return () => request.abort();
  }, []);

  async function confirmLink() {
    if (!tokens?.accessToken) return;
    setError('');
    setBusy(true);
    try {
      let response = await linkRequest(code, 'confirm', tokens.accessToken);
      if (response.status === 401 && await refreshSession()) {
        response = await linkRequest(code, 'confirm', readStoredAccessToken());
      }
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'اتصال حساب ممکن نشد.');
      }
      setLinked(true);
      window.history.replaceState(null, '', window.location.pathname);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'اتصال حساب ممکن نشد.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main dir="rtl" className="mx-auto max-w-lg px-5 py-12">
      <h1 className="mb-4 text-2xl font-bold">اتصال حساب اونیتو به تلگرام</h1>
      {linked ? (
        <p role="status">حساب متصل شد. به ربات تلگرام برگردید.</p>
      ) : (
        <>
          {error && <p role="alert" className="mb-4">{error}</p>}
          {telegram && (
            <>
              <p className="mb-2">
                حساب تلگرام موردنظر <bdi className="font-bold">{telegram.firstName}</bdi>
                {' '}<bdi dir="ltr">({telegram.username ? '@' + telegram.username : '#' + telegram.telegramId})</bdi>
              </p>
              <p className="mb-5">با تأیید، این حساب تلگرام به سوابق خرید و اقساط شما دسترسی خواهد داشت.</p>
              {loading ? (
                <p role="status">در حال بررسی نشست اونیتو…</p>
              ) : user && tokens && !isDemo ? (
                <>
                  <p className="mb-3">حساب اونیتو <bdi className="font-bold" dir="ltr">{user.phone}</bdi></p>
                  <button
                    className="min-h-11 rounded-xl bg-slate-900 px-5 py-2 font-bold text-white focus-visible:outline focus-visible:outline-offset-4 disabled:opacity-60 dark:bg-white dark:text-slate-900"
                    type="button"
                    disabled={busy}
                    onClick={confirmLink}
                  >
                    {busy ? 'در حال اتصال…' : 'تأیید و اتصال حساب'}
                  </button>
                </>
              ) : <AuthForm />}
            </>
          )}
          {!telegram && !error && <p role="status">در حال بررسی لینک اتصال…</p>}
        </>
      )}
    </main>
  );
}
