import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { randomUUID } from "node:crypto";
import type { SignOptions } from "jsonwebtoken";
import type {
  LoginBody,
  RefreshBody,
  RegisterBody,
  RequestOtpBody,
} from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { OtpGatewayService } from "./otp-gateway.service";
import { RbacService } from "./rbac.service";
import { hashPassword, sha256, verifyPassword } from "./crypto.util";

/** Roles that always authenticate with phone + password (no OTP). */
const PASSWORD_ONLY_ROLES = ["admin", "super_admin", "publisher"];

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly otpGateway: OtpGatewayService,
    private readonly rbac: RbacService
  ) {}

  // ── OTP ────────────────────────────────────────────────────────────
  /**
   * OTP is for end customers only — staff (admin/super_admin/publisher) must
   * log in with phone + password, so we never send codes to their numbers.
   */
  async requestOtp(dto: RequestOtpBody) {
    const existing = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
      include: { roles: { include: { role: true } } },
    });

    // Smart flow: a store login form only asks for the phone once. If the
    // number is not registered yet and the caller asked for a login code, we
    // issue a register-purpose code and tell the client it needs to register.
    let purpose = dto.purpose;
    let needsRegister = false;
    if (dto.purpose === "login" && !existing) {
      purpose = "register";
      needsRegister = true;
    } else if (dto.purpose === "register" && existing) {
      throw new ConflictException("این شماره قبلاً ثبت شده است.");
    }

    // Staff accounts are password-only: reject OTP requests for them.
    if (
      existing &&
      existing.roles.some((r) => PASSWORD_ONLY_ROLES.includes(r.role.slug))
    ) {
      throw new UnauthorizedException(
        "این شماره با کد تایید وارد نمی‌شود. لطفاً از رمز عبور استفاده کنید."
      );
    }

    // Delegated flow: the central sms-gateway generates & delivers the code.
    // This backend has no OTP generation of its own any more — a missing or
    // broken gateway fails loudly here instead of quietly issuing a code the
    // customer would never receive.
    if (!this.otpGateway.enabled) {
      this.logger.error("OTP gateway is not configured (OTP_GATEWAY_URL/API_KEY/API_SECRET)");
      throw new ServiceUnavailableException(
        "سرویس ارسال کد تایید در دسترس نیست. لطفاً با پشتیبانی تماس بگیرید."
      );
    }

    let gw: { requestId: string; expiresIn: number; resendAfter: number };
    try {
      gw = await this.otpGateway.request(dto.phone, purpose);
    } catch (err) {
      // The gateway's own reason goes to the log; the customer only needs to
      // know that no code was sent.
      this.logger.error(
        `OTP gateway request failed for ${dto.phone} (${purpose}): ${(err as Error).message}`
      );
      throw new ServiceUnavailableException(
        "ارسال کد تایید ناموفق بود. لطفاً دوباره تلاش کنید."
      );
    }

    await this.prisma.gatewayOtpRequest.create({
      data: {
        requestId: gw.requestId,
        phone: dto.phone,
        purpose,
      },
    });

    return {
      success: true,
      message: "کد تایید ارسال شد.",
      needsRegister,
      requestId: gw.requestId,
      expiresIn: gw.expiresIn,
      resendAfter: gw.resendAfter,
    };
  }

  // ── Register (password OR OTP) ─────────────────────────────────────
  async register(dto: RegisterBody) {
    const existing = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    if (existing) throw new ConflictException("این شماره قبلاً ثبت شده است.");

    if (dto.otp) {
      const ok = await this.verifyOtp(dto.phone, dto.otp, "register");
      if (!ok) throw new UnauthorizedException("کد تایید نامعتبر یا منقضی است.");
    } else if (!dto.password) {
      throw new BadRequestException("رمز عبور یا کد تایید الزامی است.");
    }

    const user = await this.prisma.user.create({
      data: {
        phone: dto.phone,
        ...(dto.password ? { passwordHash: hashPassword(dto.password) } : {}),
        displayName: dto.displayName ?? `کاربر ${dto.phone.slice(-4)}`,
        username: `user_${Date.now()}`,
      },
    });

    await this.prisma.customer.create({ data: { userId: user.id } });

    const tokens = await this.issueTokens(user.id);
    return {
      success: true,
      data: {
        user: { id: user.id, phone: user.phone, displayName: user.displayName },
        ...tokens,
      },
    };
  }

  // ── Login (password OR OTP) ────────────────────────────────────────
  async login(dto: LoginBody) {
    const user = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
      include: { roles: { include: { role: true } } },
    });
    if (!user) throw new UnauthorizedException("شماره موبایل یا رمز عبور اشتباه است.");
    if (user.status === "suspended") throw new UnauthorizedException("حساب غیرفعال است.");

    const isStaff = user.roles.some((r) => PASSWORD_ONLY_ROLES.includes(r.role.slug));

    if (dto.password) {
      if (!user.passwordHash || !verifyPassword(dto.password, user.passwordHash)) {
        throw new UnauthorizedException("شماره موبایل یا رمز عبور اشتباه است.");
      }
    } else if (dto.otp) {
      // Staff must never log in with an OTP — password only.
      if (isStaff) {
        throw new UnauthorizedException("ورود این حساب فقط با رمز عبور امکان‌پذیر است.");
      }
      const ok = await this.verifyOtp(dto.phone, dto.otp, "login");
      if (!ok) throw new UnauthorizedException("کد تایید نامعتبر یا منقضی است.");
    } else {
      throw new BadRequestException("رمز عبور یا کد تایید الزامی است.");
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.issueTokens(user.id);
    return {
      success: true,
      data: {
        user: { id: user.id, phone: user.phone, displayName: user.displayName },
        ...tokens,
      },
    };
  }

  // ── Refresh (rotates the refresh token) ────────────────────────────
  async refresh(dto: RefreshBody) {
    let payload: { sub: string };
    try {
      payload = this.jwt.verify<{ sub: string }>(dto.refreshToken, {
        secret: this.config.get<string>("refreshSecret"),
      });
    } catch {
      throw new UnauthorizedException("توکن تمدید نامعتبر است.");
    }

    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(dto.refreshToken) },
    });
    if (!record || record.revokedAt || record.expiresAt < new Date()) {
      throw new UnauthorizedException("توکن تمدید منقضی شده است.");
    }

    // Rotate: revoke this token, issue a fresh one.
    await this.prisma.refreshToken.update({
      where: { id: record.id },
      data: { revokedAt: new Date() },
    });

    const user = await this.prisma.user.findUnique({ where: { id: record.userId } });
    if (!user) throw new UnauthorizedException();

    const tokens = await this.issueTokens(user.id);
    return { success: true, data: tokens };
  }

  // ── Logout ─────────────────────────────────────────────────────────
  async logout(dto: RefreshBody) {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(dto.refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true, message: "خروج انجام شد." };
  }

  // ── Tokens ─────────────────────────────────────────────────────────
  private async issueTokens(userId: string): Promise<TokenPair> {
    const rbac = await this.rbac.loadUserRbac(userId);

    const accessToken = this.jwt.sign(
      {
        sub: userId,
        roles: rbac.roleSlugs,
        permissions: rbac.permissions,
        publisherId: rbac.publisherId,
      },
      {
        secret: this.config.get<string>("jwtSecret"),
        expiresIn: this.config.get<string>("jwtExpiresIn") as SignOptions["expiresIn"],
      }
    );

    // jti makes every token unique — JWT `iat` has second granularity, so two
    // logins for the same user within one second would otherwise produce an
    // identical token and collide on the unique token_hash column.
    const refreshToken = this.jwt.sign(
      { sub: userId, jti: randomUUID() },
      {
        secret: this.config.get<string>("refreshSecret"),
        expiresIn: this.config.get<string>("refreshExpiresIn") as SignOptions["expiresIn"],
      }
    );

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    return { accessToken, refreshToken, expiresIn: 900 };
  }

  // ── OTP verification (gateway only) ────────────────────────────────
  /**
   * Verify a customer-submitted code against the central sms-gateway, the only
   * OTP authority: this backend never generates, stores or checks codes itself.
   *
   * The request id to verify against is the newest unconsumed entry for this
   * phone+purpose in `gateway_otp_requests`. A plain "no" (or no pending
   * request at all) returns false — the caller reports "code invalid or
   * expired"; an unreachable or unconfigured gateway throws, so a customer is
   * never told their correct code was wrong.
   */
  private async verifyOtp(phone: string, code: string, purpose: string): Promise<boolean> {
    if (!this.otpGateway.enabled) {
      this.logger.error("OTP gateway is not configured (OTP_GATEWAY_URL/API_KEY/API_SECRET)");
      throw new ServiceUnavailableException(
        "ورود با کد تایید در حال حاضر امکان‌پذیر نیست. لطفاً با پشتیبانی تماس بگیرید."
      );
    }

    let pending: { id: string; requestId: string } | null = null;
    try {
      pending = await this.prisma.gatewayOtpRequest.findFirst({
        where: { phone, purpose, verified: false },
        orderBy: { createdAt: "desc" },
      });
    } catch (err) {
      // A deploy that ships this code without running `prisma migrate deploy`
      // leaves gateway_otp_requests missing — say so in the log (the customer
      // only needs an actionable retry message).
      this.logger.error(
        `gateway_otp_requests lookup failed — run "prisma migrate deploy" ` +
          `(missing table?): ${(err as Error).message}`
      );
      throw new ServiceUnavailableException(
        "خطا در بررسی کد تایید. لطفاً دوباره تلاش کنید."
      );
    }

    // No code was requested for this phone+purpose, or the last one was already
    // used — there is nothing left to verify against.
    if (!pending) return false;

    let verified: boolean;
    try {
      verified = await this.otpGateway.verify(phone, code, pending.requestId);
    } catch (err) {
      this.logger.error(
        `OTP gateway verify failed for ${phone}: ${(err as Error).message}`
      );
      throw new ServiceUnavailableException(
        "بررسی کد تایید ناموفق بود. لطفاً دوباره تلاش کنید."
      );
    }

    if (verified) {
      await this.prisma.gatewayOtpRequest.update({
        where: { id: pending.id },
        data: { verified: true },
      });
    }
    return verified;
  }
}