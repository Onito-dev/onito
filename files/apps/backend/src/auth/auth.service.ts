import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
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
import { phoneStorageVariants } from "../common/utils/phone";
import { PrismaService } from "../prisma/prisma.service";
import { OtpGatewayService } from "./otp-gateway.service";
import { RbacService } from "./rbac.service";
import { hashPassword, sha256, verifyPassword } from "./crypto.util";

/** Roles that always authenticate with phone + password (no OTP). */
const PASSWORD_ONLY_ROLES = ["admin", "super_admin", "publisher"];

/**
 * The subscriber number: digit characters only (either alphabet), last ten.
 * Two phones with the same one are the same human, however the row was written.
 */
function subscriberDigits(phone: string): string {
  return phone
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/\D/g, "")
    .slice(-10);
}

/**
 * Failed sign-in attempts per phone number. The per-IP rate limit cannot stop
 * someone who rotates addresses, so the number being attacked carries its own
 * budget: after MAX_FAILURES wrong passwords or codes it is locked for the rest
 * of the window. In-process on purpose (one backend instance); a restart only
 * resets the counters.
 */
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; resetAt: number }>();

function failureKey(phone: string) {
  return subscriberDigits(phone) || phone;
}

function assertNotLocked(phone: string) {
  const entry = failures.get(failureKey(phone));
  if (entry && entry.resetAt > Date.now() && entry.count >= MAX_FAILURES) {
    const minutes = Math.ceil((entry.resetAt - Date.now()) / 60_000);
    throw new HttpException(
      `تلاش‌های ناموفق زیاد بود. ${minutes} دقیقهٔ دیگر دوباره امتحان کنید.`,
      HttpStatus.TOO_MANY_REQUESTS
    );
  }
}

function recordFailure(phone: string) {
  const key = failureKey(phone);
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || entry.resetAt <= now) failures.set(key, { count: 1, resetAt: now + FAILURE_WINDOW_MS });
  else entry.count++;
  if (failures.size > 50_000) {
    for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
  }
}

function clearFailures(phone: string) {
  failures.delete(failureKey(phone));
}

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

  // ── Account lookup ─────────────────────────────────────────────────
  /**
   * Every account that may be the customer behind a typed phone number.
   *
   * Looking the number up as an exact string was the root of the "it deletes
   * my account and registers me again" report: a row imported as `+98912…`
   * (or any other storage format) never matched, so a returning customer was
   * read as a first-time visitor — the code was issued as a *register* code and
   * `register` then created a SECOND user + customer for the same human. The
   * old row was never deleted; it simply stopped being the account the customer
   * signed into, which hides all of its orders, wallet and addresses.
   *
   * The exact string wins (that is what the customer typed); otherwise the
   * OLDEST account wins, because imported data and its order history hang off
   * it. Duplicates are shouted about instead of being silently picked from.
   */
  private async findAccountsByPhone(phone: string) {
    const accounts = await this.prisma.user.findMany({
      where: { phone: { in: phoneStorageVariants(phone) } },
      include: { roles: { include: { role: true } } },
      orderBy: { createdAt: "asc" },
    });
    if (accounts.length <= 1) return accounts.length ? accounts : this.fallbackByDigits(phone);

    this.logger.error(
      `duplicate accounts for ${phone}: ${accounts
        .map((a) => `${a.id}(${a.phone ?? "-"})`)
        .join(", ")} — signing in to the oldest one; the others need a manual merge`
    );
    const exact = accounts.find((a) => a.phone === phone);
    return exact ? [exact, ...accounts.filter((a) => a.id !== exact.id)] : accounts;
  }

  /**
   * Last resort for rows whose phone is stored in a shape no prefix rule can
   * predict — `0912 345 6789`, `+98 (912) 345-6789`, `٠٩١٢٣٤٥٦٧٨٩`. Compare the
   * last ten digits (the subscriber number) in SQL, the only place that can
   * strip separators and non-ASCII digits. Deliberately a fallback, wrapped so
   * a broken query degrades to "unknown number" instead of failing the login.
   */
  private async fallbackByDigits(phone: string) {
    const national = phone.replace(/\D/g, "").slice(-10);
    if (!/^9\d{9}$/.test(national)) return [];
    try {
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM users
         WHERE right(
                 regexp_replace(translate(phone, '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[^0-9]', '', 'g'),
                 10
               ) = ${national}
         ORDER BY created_at ASC
         LIMIT 1`;
      const id = rows[0]?.id;
      if (!id) return [];
      this.logger.warn(`phone ${phone} matched an unconventionally stored row (user ${id})`);
      const account = await this.prisma.user.findUnique({
        where: { id },
        include: { roles: { include: { role: true } } },
      });
      return account ? [account] : [];
    } catch (err) {
      this.logger.error(`digits phone lookup failed for ${phone}: ${(err as Error).message}`);
      return [];
    }
  }

  /**
   * Rewrite a non-canonical stored phone once the customer has proved ownership
   * by signing in, so the same human can never be looked up two ways again.
   * Skipped when a duplicate already owns the canonical number (that needs a
   * merge, not an overwrite) and never allowed to fail a login.
   */
  private async canonicalizeStoredPhone(
    account: { id: string; phone: string | null },
    typedPhone: string
  ) {
    if (!account.phone || account.phone === typedPhone) return;
    // Guard on the subscriber number, not on the prefix: it is the same proof
    // the lookup itself used, so a row reachable by any lookup is repairable.
    if (subscriberDigits(account.phone) !== subscriberDigits(typedPhone)) return;
    if (!/^9\d{9}$/.test(subscriberDigits(account.phone))) return; // not a mobile at all
    try {
      const taken = await this.prisma.user.findUnique({ where: { phone: typedPhone } });
      if (taken) {
        this.logger.error(
          `cannot normalise ${account.id}: ${typedPhone} is already taken by ${taken.id}`
        );
        return;
      }
      await this.prisma.user.update({ where: { id: account.id }, data: { phone: typedPhone } });
      this.logger.warn(`normalised imported phone of user ${account.id} to ${typedPhone}`);
    } catch (err) {
      this.logger.error(`phone normalisation failed for ${account.id}: ${(err as Error).message}`);
    }
  }

  /** The shared tail of login and of registering a phone that already exists. */
  private async signIn(
    account: { id: string; phone: string | null; displayName: string; status: string },
    typedPhone: string
  ) {
    // Every way in (login, or registering a number that already exists) ends
    // here, so this is the one place a suspended account must be turned away.
    if (account.status !== "active") throw new UnauthorizedException("حساب غیرفعال است.");
    clearFailures(typedPhone);
    await this.canonicalizeStoredPhone(account, typedPhone);
    await this.prisma.user.update({
      where: { id: account.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.issueTokens(account.id);
    return {
      success: true,
      data: {
        user: { id: account.id, phone: typedPhone, displayName: account.displayName },
        ...tokens,
      },
    };
  }

  // ── OTP ────────────────────────────────────────────────────────────
  /**
   * OTP is for end customers only — staff (admin/super_admin/publisher) must
   * log in with phone + password, so we never send codes to their numbers.
   */
  async requestOtp(dto: RequestOtpBody) {
    const existing = (await this.findAccountsByPhone(dto.phone))[0] ?? null;

    // Smart flow: a store login form only asks for the phone once. If the
    // number is not registered yet and the caller asked for a login code, we
    // issue a register-purpose code and tell the client it needs to register.
    let purpose = dto.purpose;
    let needsRegister = false;
    if (dto.purpose === "login" && !existing) {
      purpose = "register";
      needsRegister = true;
    } else if (dto.purpose === "register" && existing) {
      throw new ConflictException("این شماره قبلاً ثبت شده است. لطفاً با همین شماره وارد شوید.");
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
    assertNotLocked(dto.phone);
    const existing = (await this.findAccountsByPhone(dto.phone))[0];

    // An OTP proves the customer owns this number, so an existing account is
    // not a conflict — it is the account they must be signed into. Registering
    // a second row here is exactly what made returning customers look freshly
    // registered and hid their history behind an orphaned account.
    if (existing && dto.otp) {
      if (existing.roles.some((r) => PASSWORD_ONLY_ROLES.includes(r.role.slug))) {
        throw new UnauthorizedException("ورود این حساب فقط با رمز عبور امکان‌پذیر است.");
      }
      // The code may have been issued as a login code (the storefront asks for a
      // login code and only learns it needs to register from the answer), so
      // both purposes are accepted here.
      if (!(await this.verifyOtpForAnyPurpose(dto.phone, dto.otp, ["register", "login"]))) {
        recordFailure(dto.phone);
        throw new UnauthorizedException("کد تایید نامعتبر یا منقضی است.");
      }
      // Never rename an account behind the customer's back; only fill a blank one.
      if (dto.displayName && !existing.displayName) {
        await this.prisma.user.update({
          where: { id: existing.id },
          data: { displayName: dto.displayName },
        });
        existing.displayName = dto.displayName;
      }
      return this.signIn(existing, dto.phone);
    }

    // A password alone never proves ownership of an existing account.
    if (existing) {
      throw new ConflictException("این شماره قبلاً ثبت شده است. لطفاً با همین شماره وارد شوید.");
    }

    // A new account must prove the number belongs to the person creating it.
    // A password alone let anyone claim someone else's number in advance and
    // later read everything the real owner did inside that account.
    if (!dto.otp) {
      throw new BadRequestException("برای ثبت‌نام، کد تایید پیامک‌شده لازم است.");
    }
    const ok = await this.verifyOtp(dto.phone, dto.otp, "register");
    if (!ok) {
      recordFailure(dto.phone);
      throw new UnauthorizedException("کد تایید نامعتبر یا منقضی است.");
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
    clearFailures(dto.phone);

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
    assertNotLocked(dto.phone);
    const user = (await this.findAccountsByPhone(dto.phone))[0];
    if (!user) {
      recordFailure(dto.phone);
      throw new UnauthorizedException("شماره موبایل یا رمز عبور اشتباه است.");
    }
    if (user.status !== "active") throw new UnauthorizedException("حساب غیرفعال است.");

    const isStaff = user.roles.some((r) => PASSWORD_ONLY_ROLES.includes(r.role.slug));

    if (dto.password) {
      if (!user.passwordHash || !verifyPassword(dto.password, user.passwordHash)) {
        recordFailure(dto.phone);
        throw new UnauthorizedException("شماره موبایل یا رمز عبور اشتباه است.");
      }
    } else if (dto.otp) {
      // Staff must never log in with an OTP — password only.
      if (isStaff) {
        throw new UnauthorizedException("ورود این حساب فقط با رمز عبور امکان‌پذیر است.");
      }
      const ok = await this.verifyOtp(dto.phone, dto.otp, "login");
      if (!ok) {
        recordFailure(dto.phone);
        throw new UnauthorizedException("کد تایید نامعتبر یا منقضی است.");
      }
    } else {
      throw new BadRequestException("رمز عبور یا کد تایید الزامی است.");
    }

    return this.signIn(user, dto.phone);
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
    // A suspended account must not keep minting access tokens for 7 days.
    if (user.status !== "active") throw new UnauthorizedException("حساب غیرفعال است.");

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
   * The same code may have been issued under either purpose: the storefront
   * asks for a *login* code and only learns that it has to register from the
   * answer, so a code stored as `login` must still verify a register call (and
   * the reverse). A wrong code simply finds no pending request under the other
   * purpose and is rejected by the gateway's own request id.
   */
  private async verifyOtpForAnyPurpose(
    phone: string,
    code: string,
    purposes: string[]
  ): Promise<boolean> {
    for (const purpose of purposes) {
      if (await this.verifyOtp(phone, code, purpose)) return true;
    }
    return false;
  }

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