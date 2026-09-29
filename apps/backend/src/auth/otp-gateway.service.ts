import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/**
 * Client for the central OTP & SMS gateway (github: sms-gateway).
 *
 * The gateway owns OTP generation, delivery and verification. This backend
 * never sees the code itself — it asks the gateway to send an OTP and later
 * asks the gateway whether a code the user submitted is correct.
 *
 * Enable by setting env vars:
 *   OTP_GATEWAY_URL       e.g. https://sms-gateway.example.com
 *   OTP_GATEWAY_API_KEY   application api key issued by the gateway
 *   OTP_GATEWAY_API_SECRET application api secret issued by the gateway
 *
 * All three are required for customer OTP login: there is no local fallback
 * any more, so `enabled === false` means OTP login is unavailable (and in
 * production the backend refuses to start at all — see assertProductionConfig).
 */
@Injectable()
export class OtpGatewayService {
  private readonly logger = new Logger(OtpGatewayService.name);
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;

  constructor(private readonly config: ConfigService) {
    this.baseUrl = (this.config.get<string>("otpGatewayUrl") || "").replace(/\/+$/, "");
    this.apiKey = this.config.get<string>("otpGatewayApiKey") || "";
    this.apiSecret = this.config.get<string>("otpGatewayApiSecret") || "";
  }

  /** True when the gateway is fully configured — OTP flow is delegated to it. */
  get enabled(): boolean {
    return Boolean(this.baseUrl && this.apiKey && this.apiSecret);
  }

  /** Ask the gateway to generate & deliver an OTP. Returns the request id. */
  async request(phone: string, purpose: string): Promise<{ requestId: string; expiresIn: number; resendAfter: number }> {
    const res = await this.send<{
      request_id: string;
      expires_in: number;
      resend_after: number;
    }>("/api/v1/otp/request", {
      method: "POST",
      body: JSON.stringify({ phone, purpose }),
    });
    return { requestId: res.request_id, expiresIn: res.expires_in, resendAfter: res.resend_after };
  }

  /** Verify a user-submitted code against a gateway OTP request. */
  async verify(phone: string, code: string, requestId: string): Promise<boolean> {
    const res = await this.send<{ verified: boolean; error?: string }>("/api/v1/otp/verify", {
      method: "POST",
      body: JSON.stringify({ request_id: requestId, phone, code }),
    });
    return res.verified === true;
  }

  private headers(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      "x-api-key": this.apiKey,
      "x-api-secret": this.apiSecret,
    };
  }

  private async send<T>(path: string, init: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, { ...init, headers: this.headers() });
    } catch (err) {
      throw new Error(`OTP gateway unreachable: ${(err as Error).message}`);
    }
    const body = (await res.json().catch(() => null)) as
      | T
      | { error?: { code?: string; message?: string } }
      | null;
    if (!res.ok) {
      const errBody = body as { error?: { code?: string; message?: string } } | null;
      throw new Error(
        `OTP gateway error ${res.status}: ${errBody?.error?.message || errBody?.error?.code || res.statusText}`
      );
    }
    return body as T;
  }
}
