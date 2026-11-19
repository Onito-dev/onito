import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';

const BASE = 'https://api.mydigipay.com/digipay/api';
export class DigipayApiError extends BadGatewayException {
  constructor(public readonly code: number | undefined, public readonly httpStatus: number) {
    super('درخواست دیجی‌پی انجام نشد؛ وضعیت پرداخت را دوباره بررسی کنید.');
  }
}
export function digipayRial(toman: bigint): number {
  if (toman < 0n || toman * 10n > BigInt(Number.MAX_SAFE_INTEGER)) throw new BadGatewayException('مبلغ دیجی‌پی نامعتبر است.');
  return Number(toman * 10n);
}

@Injectable()
export class DigipayClient {
  private token?: { access: string; refresh?: string; expires: number };
  private authenticating?: Promise<string>;
  configured(): boolean {
    if (!['DIGIPAY_CLIENT_ID', 'DIGIPAY_CLIENT_SECRET', 'DIGIPAY_USERNAME', 'DIGIPAY_PASSWORD', 'DIGIPAY_RETURN_URL'].every(key => process.env[key]?.trim())) return false;
    try {
      const callback = new URL(process.env.DIGIPAY_RETURN_URL!);
      return callback.protocol === 'https:' && callback.pathname === '/api/payments/digipay/callback';
    } catch { return false; }
  }
  private async login(refresh?: string): Promise<string> {
    const form = new FormData();
    form.set('grant_type', refresh ? 'refresh_token' : 'password');
    if (refresh) form.set('refresh_token', refresh);
    else { form.set('username', process.env.DIGIPAY_USERNAME!); form.set('password', process.env.DIGIPAY_PASSWORD!); }
    const response = await fetch(`${BASE}/oauth/token`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: `Basic ${Buffer.from(`${process.env.DIGIPAY_CLIENT_ID}:${process.env.DIGIPAY_CLIENT_SECRET}`).toString('base64')}` }, body: form });
    if (response.status === 401 && refresh) return this.login();
    const body = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number };
    if (!response.ok || !body?.access_token || !Number.isFinite(body.expires_in) || Number(body.expires_in) <= 0) throw new DigipayApiError(undefined, response.status);
    this.token = { access: body.access_token, refresh: body.refresh_token, expires: Date.now() + Math.max(1, Number(body.expires_in) - 30) * 1000 };
    return this.token.access;
  }
  private async authenticate(): Promise<string> {
    if (!this.configured()) throw new ServiceUnavailableException('اطلاعات اتصال دیجی‌پی کامل نیست.');
    if (this.token && this.token.expires > Date.now()) return this.token.access;
    if (!this.authenticating) this.authenticating = this.login(this.token?.refresh).finally(() => { this.authenticating = undefined; });
    return this.authenticating;
  }
  async request<T>(path: string, data?: unknown, retried = false): Promise<T> {
    try {
      const access = await this.authenticate();
      const response = await fetch(`${BASE}/${path}`, { method: data === undefined ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
        headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json; charset=UTF-8', Agent: 'WEB', 'Digipay-Version': '2026-11-19' },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
      if (response.status === 401 && !retried) { if (this.token) this.token.expires = 0; return this.request<T>(path, data, true); }
      const body = await response.json() as T & { result?: { status?: number } };
      if (!response.ok || body?.result?.status !== 0) throw new DigipayApiError(body?.result?.status, response.status);
      return body;
    } catch (error) {
      if (error instanceof BadGatewayException || error instanceof ServiceUnavailableException) throw error;
      throw new BadGatewayException('ارتباط با دیجی‌پی قطع شد؛ نتیجه قطعی نیست و دوباره بررسی خواهد شد.');
    }
  }
}
