import {
  BadRequestException,
  ConflictException,
  Injectable,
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
import { OtpService } from "./otp.service";
import { RbacService } from "./rbac.service";
import { hashPassword, sha256, verifyPassword } from "./crypto.util";

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly otp: OtpService,
    private readonly rbac: RbacService
  ) {}

  // ── OTP ────────────────────────────────────────────────────────────
  async requestOtp(dto: RequestOtpBody) {
    const existing = await this.prisma.user.findUnique({ where: { phone: dto.phone } });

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

    const code = await this.otp.issue(dto.phone, purpose);
    return {
      success: true,
      message: "کد تایید ارسال شد.",
      needsRegister,
      // Dev-only: remove when an SMS provider is configured.
      ...(this.config.get("nodeEnv") !== "production" ? { devCode: code } : {}),
    };
  }

  // ── Register (password OR OTP) ─────────────────────────────────────
  async register(dto: RegisterBody) {
    const existing = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    if (existing) throw new ConflictException("این شماره قبلاً ثبت شده است.");

    if (dto.otp) {
      const ok = await this.otp.consume(dto.phone, dto.otp, "register");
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
    const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    if (!user) throw new UnauthorizedException("شماره موبایل یا رمز عبور اشتباه است.");
    if (user.status === "suspended") throw new UnauthorizedException("حساب غیرفعال است.");

    if (dto.password) {
      if (!user.passwordHash || !verifyPassword(dto.password, user.passwordHash)) {
        throw new UnauthorizedException("شماره موبایل یا رمز عبور اشتباه است.");
      }
    } else if (dto.otp) {
      const ok = await this.otp.consume(dto.phone, dto.otp, "login");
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
}