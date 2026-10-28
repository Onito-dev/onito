import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RbacService } from '../auth/rbac.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
/** Reload RBAC on every community request; a revoked role must not survive in an old JWT. */
@Injectable()
export class CommunityGuard implements CanActivate {
 constructor(private readonly db: PrismaService, private readonly rbac: RbacService) {}
 async canActivate(context: ExecutionContext) {
  const req = context.switchToHttp().getRequest<{ user: AuthUser }>();
  const user = await this.db.user.findUnique({ where: { id: req.user.id }, select: { status: true } });
  if (user?.status !== 'active') throw new UnauthorizedException('حساب فعال نیست.');
  const live = await this.rbac.loadUserRbac(req.user.id);
  req.user = { id: req.user.id, roles: live.roleSlugs, permissions: live.permissions, publisherId: live.publisherId ?? undefined };
  return true;
 }
}
