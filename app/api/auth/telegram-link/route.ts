import { createHmac } from 'node:crypto';
import { authHeader, backendFetch } from '@/src/lib/backend-proxy';

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const code = typeof body?.code === 'string' ? body.code : '';
  if (!/^[\w-]{43}$/.test(code) || !['preview', 'confirm'].includes(body?.action)) {
    return Response.json({ error: 'لینک اتصال معتبر نیست.' }, { status: 400 });
  }

  const secret = process.env.ONITO_TELEGRAM_LINK_SECRET?.trim() ?? '';
  try {
    const botOrigin = new URL(process.env.ONITO_TELEGRAM_BOT_ORIGIN ?? '');
    if (botOrigin.protocol !== 'https:' || botOrigin.username || botOrigin.password || secret.length < 32) {
      throw new Error('پیکربندی اتصال حساب تکمیل نشده است.');
    }

    const preview = body.action === 'preview';
    let payload: Record<string, string> = { code };
    if (!preview) {
      const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
      if (!token) return Response.json({ error: 'ابتدا وارد حساب اونیتو شوید.' }, { status: 401 });
      const profile = await backendFetch<{ success: boolean; data?: { user?: { phone?: string } } }>('/api/v1/me', {
        headers: authHeader(token),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      const phone = profile.data?.user?.phone;
      if (!profile.success || typeof phone !== 'string' || !phone) {
        return Response.json({ error: 'شمارهٔ حساب اونیتو یافت نشد.' }, { status: 403 });
      }

      const signature = createHmac('sha256', secret).update(JSON.stringify([code, phone])).digest('hex');
      payload = { code, phone, signature };
    }

    const segment = preview ? 'preview' : 'complete';
    const result = await fetch(new URL('/api/account/link/' + segment, botOrigin), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (result.status === 404 || result.status === 403) {
      return Response.json({ error: 'لینک اتصال منقضی یا مصرف شده است. از تلگرام لینک تازه بگیرید.' }, { status: 409 });
    }
    if (!result.ok) throw new Error('ارتباط با ربات برقرار نشد.');
    if (!preview) return new Response(null, { status: 204 });
    return Response.json(await result.json(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 401 || status === 403) {
      return Response.json({ error: 'نشست سایت نیاز به ورود مجدد دارد.' }, { status: 401 });
    }
    return Response.json({ error: 'اتصال به ربات موقتاً در دسترس نیست.' }, { status: 503 });
  }
}
