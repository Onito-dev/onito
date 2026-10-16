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
      this.prisma.publisherMember.findFirst({
        where: { userId },
        include: { publisher: true },
      }),
    ]);

    const roleSlugs = [...new Set(roleRows.map((r) => r.role.slug))];
    let permissions = [
      ...new Set(roleRows.flatMap((r) => r.role.permissions.map((p) => p.permission.slug))),
    ];

    if (membership?.publisher) {
      const pubPayload =
        membership.publisher.payload && typeof membership.publisher.payload === "object"
          ? (membership.publisher.payload as Record<string, unknown>)
          : {};

      if (Array.isArray(pubPayload.permissions)) {
        const customPerms = pubPayload.permissions.filter(
          (p): p is string => typeof p === "string"
        );
        if (!roleSlugs.includes("admin") && !roleSlugs.includes("super_admin")) {
          permissions = customPerms;
        }
      }
    }

    // Customers without an explicit role still get the customer marker (zero permissions).
    return {
      roleSlugs: roleSlugs.length ? roleSlugs : ["customer"],
      permissions,
      publisherId: membership?.publisherId,
    };
  }
}