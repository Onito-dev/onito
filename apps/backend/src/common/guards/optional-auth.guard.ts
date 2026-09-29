import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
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

/**
 * Authentication that does not require a session.
 *
 * Some reads are genuinely public but answer DIFFERENTLY to a signed-in caller:
 * a product's reviews are world-readable, yet they also carry `isMine`,
 * `hasVotedHelpful` and the caller's own review. Making those routes
 * auth-required would lock anonymous visitors out of the storefront; leaving
 * them completely unauthenticated would show a logged-in customer the wrong
 * state on every review.
 *
 * A valid token attaches the user. A MISSING or INVALID token is treated as an
 * anonymous visitor rather than a 401 — a public page must not break because a
 * visitor's stale token is still in their browser. Routes that truly need a
 * session keep using `AuthGuard`.
 */
@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestLike>();
    const header = request.headers.authorization;
    const token = header?.startsWith("Bearer ")
      ? header.slice(7)
      : request.cookies?.access_token;

    if (!token) return true;

    try {
      const payload = this.jwt.verify<JwtPayload>(token);
      request.user = {
        id: payload.sub,
        roles: payload.roles ?? [],
        permissions: payload.permissions ?? [],
        publisherId: payload.publisherId,
      };
    } catch {
      // Expired/forged token on a public read → anonymous, not an error.
    }
    return true;
  }
}
