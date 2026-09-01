import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AuthUser } from "../decorators/current-user.decorator";

interface RequestLike {
  headers: Record<string, string | undefined>;
  cookies?: Record<string, string | undefined>;
  user?: AuthUser;
}

interface JwtPayload {
  sub: string;
  roles: string[];
  permissions: string[];
  publisherId?: string;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestLike>();
    const header = request.headers.authorization;
    const token = header?.startsWith("Bearer ")
      ? header.slice(7)
      : request.cookies?.access_token;

    if (!token) {
      throw new UnauthorizedException("توکن احراز هویت یافت نشد.");
    }

    try {
      const payload = this.jwt.verify<JwtPayload>(token);
      request.user = {
        id: payload.sub,
        roles: payload.roles ?? [],
        permissions: payload.permissions ?? [],
        publisherId: payload.publisherId,
      };
      return true;
    } catch {
      throw new UnauthorizedException("توکن منقضی یا نامعتبر است.");
    }
  }
}