import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  BannerBody,
  BlogPostBody,
  BlogPostUpdateBody,
  FaqBody,
  PageBody,
} from "@onito/shared-types";
import {
  normalizeIranianPhone,
  STOREFRONT_MAINTENANCE_KEY,
  storefrontMaintenanceSchema,
} from "@onito/shared-types";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";
import { buildPaginated, contains, parsePagination } from "../common/utils/pagination";
import { withUniqueConflict } from "../common/utils/prisma-errors";

/** Slugs are unique per resource; a duplicate is a 409, not a 500. */
const DUPLICATE_SLUG = "این slug قبلاً استفاده شده است.";
const RESERVED_PAGES = new Set(['api', 'admin', 'shop', 'games', 'vendors', 'kickstarter', 'profile', 'checkout', 'orders', 'blog', 'pages', 'categories', 'maintenance-login']);

function validatePageSlug(slug?: string) {
  if (slug && RESERVED_PAGES.has(slug)) throw new BadRequestException('این آدرس برای بخش‌های اصلی فروشگاه رزرو شده است.');
}

/**
 * Content (محتوا) — the CMS side of the store: blog posts, standalone pages,
 * FAQ entries, banners and JSON settings. Staff-only (`content.*` permissions);
 * the storefront reads published rows through the catalog/public routes.
 *
 * Nothing here touches money, so the rules stay simple: unique slug, publish
 * stamps `publishedAt`, and every mutation is audited.
 */
@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  // ── Blog posts ──────────────────────────────────────────────────────────

  async listPosts(query: Record<string, unknown>) {
    const params = parsePagination(query);
    const where: Prisma.BlogPostWhereInput = {};
    if (typeof query.status === "string" && query.status) where.status = query.status;
    if (params.search) {
      where.OR = [{ titleFa: contains(params.search) }, { slug: contains(params.search) }];
    }

    const [data, total] = await Promise.all([
      this.prisma.blogPost.findMany({
        where,
        orderBy: params.orderBy as Prisma.BlogPostOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.blogPost.count({ where }),
    ]);
    return buildPaginated(data, total, params);
  }

  async getPost(id: string) {
    const post = await this.prisma.blogPost.findUnique({ where: { id } });
    if (!post) throw new NotFoundException("نوشته یافت نشد.");
    return post;
  }

  async createPost(body: BlogPostBody, user: AuthUser, ip?: string) {
    const post = await withUniqueConflict(
      "نوشته",
      () =>
        this.prisma.blogPost.create({
          data: { ...body, authorId: user.id, publishedAt: body.status === "published" ? new Date() : null },
        }),
      DUPLICATE_SLUG,
    );

    await this.audit.write({
      actor: user,
      ip,
      action: "CREATE_BLOG_POST",
      entityKind: "BlogPost",
      entityId: post.id,
      newValue: { slug: post.slug, titleFa: post.titleFa, status: post.status },
    });
    return post;
  }

  async updatePost(id: string, body: BlogPostUpdateBody, user: AuthUser, ip?: string) {
    const current = await this.getPost(id);
    if (current.status === 'published' && body.slug && body.slug !== current.slug) throw new BadRequestException('برای حفظ آدرس منتشرشده، اسلاگ این مقاله را تغییر ندهید.');

    const updated = await withUniqueConflict(
      "نوشته",
      () =>
        this.prisma.blogPost.update({
          where: { id },
          data: {
            ...body,
            // Publishing stamps the date once; moving back to draft clears it so a
            // later re-publish does not keep a stale (or future-looking) date.
            ...(body.status
              ? {
                  publishedAt:
                    body.status === "published"
                      ? current.publishedAt ?? new Date()
                      : null,
                }
              : {}),
          },
        }),
      DUPLICATE_SLUG,
    );

    await this.audit.write({
      actor: user,
      ip,
      action: "UPDATE_BLOG_POST",
      entityKind: "BlogPost",
      entityId: id,
      previousValue: { slug: current.slug, status: current.status },
      newValue: { ...body },
    });
    return updated;
  }

  async deletePost(id: string, user: AuthUser, ip?: string) {
    const post = await this.getPost(id);
    await this.prisma.blogPost.delete({ where: { id } });
    await this.audit.write({
      actor: user,
      ip,
      action: "DELETE_BLOG_POST",
      entityKind: "BlogPost",
      entityId: id,
      previousValue: { slug: post.slug, titleFa: post.titleFa },
    });
    return { id, deleted: true };
  }

  // ── Pages ───────────────────────────────────────────────────────────────

  async listPages(query: Record<string, unknown>) {
    const params = parsePagination(query);
    const where: Prisma.PageWhereInput = {};
    if (typeof query.status === "string" && query.status) where.status = query.status;
    if (params.search) {
      where.OR = [{ titleFa: contains(params.search) }, { slug: contains(params.search) }];
    }

    const [data, total] = await Promise.all([
      this.prisma.page.findMany({
        where,
        orderBy: params.orderBy as Prisma.PageOrderByWithRelationInput,
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.page.count({ where }),
    ]);
    return buildPaginated(data, total, params);
  }

  async getPage(id: string) {
    const page = await this.prisma.page.findUnique({ where: { id } });
    if (!page) throw new NotFoundException("صفحه یافت نشد.");
    return page;
  }

  async createPage(body: PageBody, user: AuthUser, ip?: string) {
    validatePageSlug(body.slug);
    const page = await withUniqueConflict(
      "صفحه",
      () => this.prisma.page.create({ data: body }),
      DUPLICATE_SLUG,
    );

    await this.audit.write({
      actor: user,
      ip,
      action: "CREATE_PAGE",
      entityKind: "Page",
      entityId: page.id,
      newValue: { slug: page.slug, titleFa: page.titleFa, status: page.status },
    });
    return page;
  }

  async updatePage(
    id: string,
    body: Partial<PageBody>,
    user: AuthUser,
    ip?: string
  ) {
    const current = await this.getPage(id);
    validatePageSlug(body.slug);
    if (current.status === 'published' && body.slug && body.slug !== current.slug) throw new BadRequestException('برای حفظ آدرس منتشرشده، اسلاگ این صفحه را تغییر ندهید.');
    const updated = await withUniqueConflict(
      "صفحه",
      () => this.prisma.page.update({ where: { id }, data: body }),
      DUPLICATE_SLUG,
    );

    await this.audit.write({
      actor: user,
      ip,
      action: "UPDATE_PAGE",
      entityKind: "Page",
      entityId: id,
      previousValue: { slug: current.slug, status: current.status },
      newValue: { ...body },
    });
    return updated;
  }

  async deletePage(id: string, user: AuthUser, ip?: string) {
    const page = await this.getPage(id);
    await this.prisma.page.delete({ where: { id } });
    await this.audit.write({
      actor: user,
      ip,
      action: "DELETE_PAGE",
      entityKind: "Page",
      entityId: id,
      previousValue: { slug: page.slug, titleFa: page.titleFa },
    });
    return { id, deleted: true };
  }

  // ── FAQs ────────────────────────────────────────────────────────────────

  async listFaqs(query: Record<string, unknown>) {
    const params = parsePagination(query);
    const where: Prisma.FaqWhereInput = {};
    if (query.isPublished !== undefined && query.isPublished !== "") {
      where.isPublished = String(query.isPublished) === "true";
    }
    if (params.search) {
      where.OR = [
        { questionFa: contains(params.search) },
        { answerFa: contains(params.search) },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.faq.findMany({
        where,
        orderBy: { sortOrder: "asc" },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.faq.count({ where }),
    ]);
    return buildPaginated(data, total, params);
  }

  async getFaq(id: string) {
    const faq = await this.prisma.faq.findUnique({ where: { id } });
    if (!faq) throw new NotFoundException("پرسش یافت نشد.");
    return faq;
  }

  async createFaq(body: FaqBody, user: AuthUser, ip?: string) {
    const faq = await this.prisma.faq.create({ data: body });
    await this.audit.write({
      actor: user,
      ip,
      action: "CREATE_FAQ",
      entityKind: "Faq",
      entityId: faq.id,
      newValue: { questionFa: faq.questionFa },
    });
    return faq;
  }

  async updateFaq(id: string, body: Partial<FaqBody>, user: AuthUser, ip?: string) {
    const current = await this.getFaq(id);
    const updated = await this.prisma.faq.update({ where: { id }, data: body });
    await this.audit.write({
      actor: user,
      ip,
      action: "UPDATE_FAQ",
      entityKind: "Faq",
      entityId: id,
      previousValue: { questionFa: current.questionFa, isPublished: current.isPublished },
      newValue: { ...body },
    });
    return updated;
  }

  async deleteFaq(id: string, user: AuthUser, ip?: string) {
    const faq = await this.getFaq(id);
    await this.prisma.faq.delete({ where: { id } });
    await this.audit.write({
      actor: user,
      ip,
      action: "DELETE_FAQ",
      entityKind: "Faq",
      entityId: id,
      previousValue: { questionFa: faq.questionFa },
    });
    return { id, deleted: true };
  }

  // ── Banners ─────────────────────────────────────────────────────────────

  async listBanners(query: Record<string, unknown>) {
    const params = parsePagination(query);
    const where: Prisma.BannerWhereInput = {};
    if (typeof query.placement === "string" && query.placement) {
      where.placement = query.placement;
    }
    if (query.isActive !== undefined && query.isActive !== "") {
      where.isActive = String(query.isActive) === "true";
    }

    const [data, total] = await Promise.all([
      this.prisma.banner.findMany({
        where,
        orderBy: [{ placement: "asc" }, { sortOrder: "asc" }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.banner.count({ where }),
    ]);
    return buildPaginated(data, total, params);
  }

  async getBanner(id: string) {
    const banner = await this.prisma.banner.findUnique({ where: { id } });
    if (!banner) throw new NotFoundException("بنر یافت نشد.");
    return banner;
  }

  async createBanner(body: BannerBody, user: AuthUser, ip?: string) {
    const banner = await this.prisma.banner.create({ data: body });
    await this.audit.write({
      actor: user,
      ip,
      action: "CREATE_BANNER",
      entityKind: "Banner",
      entityId: banner.id,
      newValue: { placement: banner.placement, isActive: banner.isActive },
    });
    return banner;
  }

  async updateBanner(
    id: string,
    body: Partial<BannerBody>,
    user: AuthUser,
    ip?: string
  ) {
    const current = await this.getBanner(id);
    const updated = await this.prisma.banner.update({ where: { id }, data: body });
    await this.audit.write({
      actor: user,
      ip,
      action: "UPDATE_BANNER",
      entityKind: "Banner",
      entityId: id,
      previousValue: { placement: current.placement, isActive: current.isActive },
      newValue: { ...body },
    });
    return updated;
  }

  async deleteBanner(id: string, user: AuthUser, ip?: string) {
    const banner = await this.getBanner(id);
    await this.prisma.banner.delete({ where: { id } });
    await this.audit.write({
      actor: user,
      ip,
      action: "DELETE_BANNER",
      entityKind: "Banner",
      entityId: id,
      previousValue: { placement: banner.placement, titleFa: banner.titleFa },
    });
    return { id, deleted: true };
  }

  // ── Settings (key/value JSON) ───────────────────────────────────────────

  async storefrontMaintenanceAccess(user?: AuthUser) {
    const row = await this.prisma.setting.findUnique({ where: { key: STOREFRONT_MAINTENANCE_KEY } });
    const setting = row ? storefrontMaintenanceSchema.parse(row.value) : null;
    if (!setting?.enabled) return { enabled: false, allowed: true };
    const notice = { enabled: true, reason: setting.reason };
    if (!user || !setting.allowedPhones.length) return { ...notice, allowed: false };

    const account = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { phone: true, status: true },
    });
    const allowed = Boolean(account?.status === "active" && account.phone &&
      setting.allowedPhones.includes(normalizeIranianPhone(account.phone)));
    return { ...notice, allowed };
  }

  private requireSettingAccess(key: string, user?: AuthUser) {
    if (key === STOREFRONT_MAINTENANCE_KEY &&
      !user?.roles.some((role) => role === "admin" || role === "super_admin")) {
      throw new ForbiddenException("تنظیم حالت به‌روزرسانی فقط در دسترس مدیران است.");
    }
  }

  async listSettings() {
    const rows = await this.prisma.setting.findMany({
      where: { key: { not: STOREFRONT_MAINTENANCE_KEY } },
      orderBy: { key: "asc" },
    });
    return rows;
  }

  async getSetting(key: string, user?: AuthUser) {
    this.requireSettingAccess(key, user);
    const row = await this.prisma.setting.findUnique({ where: { key } });
    if (!row) throw new NotFoundException("تنظیم یافت نشد.");
    return row;
  }

  async setSetting(key: string, value: unknown, user: AuthUser, ip?: string) {
    this.requireSettingAccess(key, user);
    if (key === STOREFRONT_MAINTENANCE_KEY) {
      const parsed = storefrontMaintenanceSchema.safeParse(value);
      if (!parsed.success) {
        throw new BadRequestException(parsed.error.issues[0]?.message || "تنظیم حالت به‌روزرسانی نامعتبر است.");
      }
      value = parsed.data;
    }
    if (key === 'digipay') {
      const { digipaySettingsSchema } = await import('../digipay/digipay.pricing');
      const parsed = digipaySettingsSchema.safeParse(value);
      if (!parsed.success) throw new BadRequestException('درصد افزایش قیمت دیجی‌پی باید بین صفر تا صد و حداکثر دو رقم اعشار باشد.');
      value = parsed.data;
    }
    if (key === 'torob_pay') {
      const { torobPaySettingsSchema } = await import('../torob-pay/torob-pay.pricing');
      const parsed = torobPaySettingsSchema.safeParse(value);
      if (!parsed.success) throw new BadRequestException('درصد افزایش قیمت ترب‌پی باید بین صفر تا صد و حداکثر دو رقم اعشار باشد.');
      value = parsed.data;
    }
    if (!key.trim() || key.length > 100) {
      throw new BadRequestException("کلید تنظیم نامعتبر است.");
    }
    const previous = await this.prisma.setting.findUnique({ where: { key } });
    const row = await this.prisma.setting.upsert({
      where: { key },
      update: { value: value as Prisma.InputJsonValue },
      create: { key, value: value as Prisma.InputJsonValue },
    });

    await this.audit.write({
      actor: user,
      ip,
      action: "UPDATE_SETTING",
      entityKind: "Setting",
      entityId: undefined,
      previousValue: { key, value: previous?.value ?? null },
      newValue: { key, value },
    });
    return row;
  }

  async deleteSetting(key: string, user: AuthUser, ip?: string) {
    const row = await this.getSetting(key, user);
    await this.prisma.setting.delete({ where: { key } });
    await this.audit.write({
      actor: user,
      ip,
      action: "DELETE_SETTING",
      entityKind: "Setting",
      previousValue: { key, value: row.value },
    });
    return { key, deleted: true };
  }
}
