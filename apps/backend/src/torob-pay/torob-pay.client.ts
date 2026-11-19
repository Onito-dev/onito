import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';

export function tomanToRial(amount: bigint): number {
  const rial = amount * 10n;
  if (rial < 0n || rial > BigInt(Number.MAX_SAFE_INTEGER)) throw new BadGatewayException('مبلغ پرداخت نامعتبر است.');
  return Number(rial);
}

@Injectable()
export class TorobPayClient {
  private token?: { value: string; expires: number };
  private authenticating?: Promise<string>;

  configured(): boolean {
    if (!['TOROB_PAY_CLIENT_ID', 'TOROB_PAY_CLIENT_SECRET', 'TOROB_PAY_USERNAME', 'TOROB_PAY_PASSWORD', 'TOROB_PAY_RETURN_URL']
      .every(key => Boolean(process.env[key]?.trim()))) return false;
    try {
      const callback = new URL(process.env.TOROB_PAY_RETURN_URL!);
      return callback.protocol === 'https:' && callback.pathname === '/api/payments/torob-pay/callback';
    } catch { return false; }
  }

  private async authenticate(): Promise<string> {
    if (!this.configured()) throw new ServiceUnavailableException('تنظیمات اتصال ترب‌پی تکمیل نشده است.');
    if (this.token && this.token.expires > Date.now()) return this.token.value;
    if (!this.authenticating) {
      this.authenticating = (async () => {
        const res = await fetch('https://cpg.torobpay.com/api/online/v1/oauth/token', {
          method: 'POST', signal: AbortSignal.timeout(12000),
          headers: { 'Content-Type': 'application/json', Authorization: `Basic ${Buffer.from(`${process.env.TOROB_PAY_CLIENT_ID}:${process.env.TOROB_PAY_CLIENT_SECRET}`).toString('base64')}` },
          body: JSON.stringify({ username: process.env.TOROB_PAY_USERNAME, password: process.env.TOROB_PAY_PASSWORD }),
        });
        const body = await res.json() as { access_token?: string } | null;
        if (!res.ok || typeof body?.access_token !== 'string') throw new BadGatewayException('احراز هویت ترب‌پی ناموفق بود.');
        this.token = { value: body.access_token, expires: Date.now() + 55 * 60000 };
        return body.access_token as string;
      })().finally(() => { this.authenticating = undefined; });
    }
    return this.authenticating;
  }

  async request<T>(path: string, data?: unknown, retried = false): Promise<T> {
    try {
      const token = await this.authenticate();
      const res = await fetch(`https://cpg.torobpay.com/api/online/${path}`, {
        method: data === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(12000),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      });
      if (res.status === 401 && !retried) { this.token = undefined; return this.request<T>(path, data, true); }
      const body = await res.json() as { successful?: boolean; response?: T } | null;
      if (!res.ok || body?.successful !== true || !body.response) throw new BadGatewayException('ارتباط با ترب‌پی ناموفق بود؛ دوباره تلاش کنید.');
      return body.response as T;
    } catch (error) {
      if (error instanceof BadGatewayException || error instanceof ServiceUnavailableException) throw error;
      throw new BadGatewayException('پاسخی از ترب‌پی دریافت نشد؛ وضعیت پرداخت دوباره بررسی می‌شود.');
    }
  }
}
