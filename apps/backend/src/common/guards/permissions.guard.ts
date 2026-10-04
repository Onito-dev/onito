import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthUser } from "../decorators/current-user.decorator";
import { PERMISSIONS_KEY } from "../decorators/permissions.decorator";

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required?.length) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (
      request.user?.roles?.includes("super_admin") ||
      request.user?.roles?.includes("admin")
    ) {
      return true;
    }

    const permissions = request.user?.permissions ?? [];
    const ok = required.some((p) => permissions.includes(p));

    if (!ok) {
      throw new ForbiddenException("دسترسی غیرمجاز.");
    }
    return true;
  }
}