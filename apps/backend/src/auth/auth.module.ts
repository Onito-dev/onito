import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import type { SignOptions } from "jsonwebtoken";
import { AuthController } from "./auth.controller";
import { MeController } from "./me.controller";
import { AuthService } from "./auth.service";
import { OtpService } from "./otp.service";
import { OtpGatewayService } from "./otp-gateway.service";
import { RbacService } from "./rbac.service";

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>("jwtSecret"),
        signOptions: {
          expiresIn: config.get<string>("jwtExpiresIn") as SignOptions["expiresIn"],
        },
      }),
    }),
  ],
  controllers: [AuthController, MeController],
  providers: [AuthService, OtpService, OtpGatewayService, RbacService],
  exports: [RbacService],
})
export class AuthModule {}