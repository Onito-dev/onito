import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

export interface RbacContext {
  roleSlugs: string[];
  permissions: string[];
  publisherId?: string;
}

@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService) {}

  async loadUserRbac(userId: string): Promise<RbacContext> {
    const [roleRows, membership] = await Promise.all([
      this.prisma.userRole.findMany({
        where: { userId },
        include: {
          role: { include: { permissions: { include: { permission: true } } } },
        },
      }),
      this.prisma.publisherMember.findFirst({ where: { userId } }),
    ]);

    const roleSlugs = [...new Set(roleRows.map((r) => r.role.slug))];
    const permissions = [
      ...new Set(roleRows.flatMap((r) => r.role.permissions.map((p) => p.permission.slug))),
    ];

    // Customers without an explicit role still get the customer marker (zero permissions).
    return {
      roleSlugs: roleSlugs.length ? roleSlugs : ["customer"],
      permissions,
      publisherId: membership?.publisherId,
    };
  }
}