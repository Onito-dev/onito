import { Body, Controller, Post } from "@nestjs/common";
import type {
  LoginBody,
  RefreshBody,
  RegisterBody,
  RequestOtpBody,
} from "@onito/shared-types";
import {
  loginBodySchema,
  refreshBodySchema,
  registerBodySchema,
  requestOtpBodySchema,
} from "@onito/shared-types";
import { AuthService } from "./auth.service";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

@Controller("v1/auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("request-otp")
  requestOtp(@Body(new ZodValidationPipe(requestOtpBodySchema)) body: RequestOtpBody) {
    return this.auth.requestOtp(body);
  }

  @Post("register")
  register(@Body(new ZodValidationPipe(registerBodySchema)) body: RegisterBody) {
    return this.auth.register(body);
  }

  @Post("login")
  login(@Body(new ZodValidationPipe(loginBodySchema)) body: LoginBody) {
    return this.auth.login(body);
  }

  @Post("refresh")
  refresh(@Body(new ZodValidationPipe(refreshBodySchema)) body: RefreshBody) {
    return this.auth.refresh(body);
  }

  @Post("logout")
  logout(@Body(new ZodValidationPipe(refreshBodySchema)) body: RefreshBody) {
    return this.auth.logout(body);
  }
}