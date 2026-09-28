import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash } from "crypto";
import { OTP_LENGTH } from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";

function hashOtp(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService
  ) {}

  async issue(phone: string, purpose: string): Promise<string> {
    // Same length as the central SMS gateway so a code looks identical
    // whichever path generated it (see OTP_LENGTH in @onito/shared-types).
    const min = 10 ** (OTP_LENGTH - 1);
    const max = 10 ** OTP_LENGTH;
    const code = String(Math.floor(min + Math.random() * (max - min)));
    const ttlSeconds = this.config.get<number>("otpTtlSeconds") ?? 120;

    await this.prisma.otp.create({
      data: {
        phone,
        codeHash: hashOtp(code),
        purpose,
        expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      },
    });

    const baseUrl = this.config.get<string>("smsApiBaseUrl") || "";
    if (baseUrl) {
      try {
        await this.sendPatternSms(phone, code);
        this.logger.log(`OTP SMS sent to ${phone} (${purpose})`);
      } catch (err) {
        // Never fail the request because SMS delivery failed — log loudly so
        // ops can investigate, but still return the code for dev fallback.
        this.logger.error(`SMS send failed for ${phone}: ${(err as Error).message}`);
      }
    } else {
      this.logger.log(`OTP issued for ${phone} (${purpose}) — SMS provider not configured`);
    }
    return code;
  }

  /**
   * Deliver an OTP via the pattern-based SMS API:
   *   POST {base}/api/send  with sending_type=pattern, the OTP as the `code`
   *   param placeholder, and the recipient in E.164 (+98…) form.
   */
  private async sendPatternSms(phone: string, code: string): Promise<void> {
    const baseUrl = this.config.get<string>("smsApiBaseUrl")!.replace(/\/$/, "");
    const token = this.config.get<string>("smsApiToken") || "";
    const patternCode = this.config.get<string>("smsPatternCode") || "";
    const fromNumber = this.config.get<string>("smsFromNumber") || "+983000505";

    // Normalize an Iranian mobile (09xxxxxxxxx) to E.164 (+989xxxxxxxxx).
    const e164 = phone.startsWith("09") ? `+98${phone.slice(1)}` : phone;

    const res = await fetch(`${baseUrl}/api/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({
        sending_type: "pattern",
        from_number: fromNumber,
        code: patternCode,
        recipients: [e164],
        params: { code },
      }),
    });

    const body = (await res.json().catch(() => null)) as
      | { meta?: { status?: boolean; message?: string } }
      | null;

    if (!res.ok || !body?.meta?.status) {
      throw new Error(
        `SMS provider returned ${res.status}: ${body?.meta?.message || res.statusText}`
      );
    }
  }

  async consume(phone: string, code: string, purpose: string): Promise<boolean> {
    const otp = await this.prisma.otp.findFirst({
      where: { phone, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
    if (!otp) return false;

    const a = Buffer.from(hashOtp(code));
    const b = Buffer.from(otp.codeHash);
    if (a.length !== b.length || a.toString("hex") !== b.toString("hex")) return false;

    await this.prisma.otp.update({
      where: { id: otp.id },
      data: { consumedAt: new Date() },
    });
    return true;
  }
}