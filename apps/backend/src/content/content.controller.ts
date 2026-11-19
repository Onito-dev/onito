import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type {
  BannerBody,
  BlogPostBody,
  BlogPostUpdateBody,
  FaqBody,
  PageBody,
  SettingValueBody,
} from "@onito/shared-types";
import {
  bannerBodySchema,
  bannerUpdateBodySchema,
  blogPostBodySchema,
  blogPostUpdateBodySchema,
  faqBodySchema,
  faqUpdateBodySchema,
  pageBodySchema,
  pageUpdateBodySchema,
  settingValueBodySchema,
} from "@onito/shared-types";
import { ContentService } from "./content.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * `/v1/content` — blog posts, pages, FAQs, banners and settings.
 * Staff-only: writes need the matching `content.*` permission.
 */
@Controller("v1/content")
@UseGuards(AuthGuard, PermissionsGuard)
export class ContentController {
  constructor(private readonly content: ContentService) {}

  // ── Blog posts ──────────────────────────────────────────────────────────

  @Get("posts")
  @Permissions("content.read")
  async listPosts(@Query() query: Record<string, unknown>) {
    return { success: true, data: await this.content.listPosts(query) };
  }

  @Post("posts")
  @Permissions("content.create")
  async createPost(
    @Body(new ZodValidationPipe(blogPostBodySchema)) body: BlogPostBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.createPost(body, user, req.ip) };
  }

  @Get("posts/:id")
  @Permissions("content.read")
  async getPost(@Param("id") id: string) {
    return { success: true, data: await this.content.getPost(id) };
  }

  @Patch("posts/:id")
  @Permissions("content.update")
  async updatePost(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(blogPostUpdateBodySchema)) body: BlogPostUpdateBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.updatePost(id, body, user, req.ip) };
  }

  @Delete("posts/:id")
  @Permissions("content.delete")
  async deletePost(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.deletePost(id, user, req.ip) };
  }

  // ── Pages ───────────────────────────────────────────────────────────────

  @Get("pages")
  @Permissions("content.read")
  async listPages(@Query() query: Record<string, unknown>) {
    return { success: true, data: await this.content.listPages(query) };
  }

  @Post("pages")
  @Permissions("content.create")
  async createPage(
    @Body(new ZodValidationPipe(pageBodySchema)) body: PageBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.createPage(body, user, req.ip) };
  }

  @Get("pages/:id")
  @Permissions("content.read")
  async getPage(@Param("id") id: string) {
    return { success: true, data: await this.content.getPage(id) };
  }

  @Patch("pages/:id")
  @Permissions("content.update")
  async updatePage(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(pageUpdateBodySchema)) body: Partial<PageBody>,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.updatePage(id, body, user, req.ip) };
  }

  @Delete("pages/:id")
  @Permissions("content.delete")
  async deletePage(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.deletePage(id, user, req.ip) };
  }

  // ── FAQs ────────────────────────────────────────────────────────────────

  @Get("faqs")
  @Permissions("content.read")
  async listFaqs(@Query() query: Record<string, unknown>) {
    return { success: true, data: await this.content.listFaqs(query) };
  }

  @Post("faqs")
  @Permissions("content.create")
  async createFaq(
    @Body(new ZodValidationPipe(faqBodySchema)) body: FaqBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.createFaq(body, user, req.ip) };
  }

  @Get("faqs/:id")
  @Permissions("content.read")
  async getFaq(@Param("id") id: string) {
    return { success: true, data: await this.content.getFaq(id) };
  }

  @Patch("faqs/:id")
  @Permissions("content.update")
  async updateFaq(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(faqUpdateBodySchema)) body: Partial<FaqBody>,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.updateFaq(id, body, user, req.ip) };
  }

  @Delete("faqs/:id")
  @Permissions("content.delete")
  async deleteFaq(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.deleteFaq(id, user, req.ip) };
  }

  // ── Banners ─────────────────────────────────────────────────────────────

  @Get("banners")
  @Permissions("content.read")
  async listBanners(@Query() query: Record<string, unknown>) {
    return { success: true, data: await this.content.listBanners(query) };
  }

  @Post("banners")
  @Permissions("content.create")
  async createBanner(
    @Body(new ZodValidationPipe(bannerBodySchema)) body: BannerBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.createBanner(body, user, req.ip) };
  }

  @Get("banners/:id")
  @Permissions("content.read")
  async getBanner(@Param("id") id: string) {
    return { success: true, data: await this.content.getBanner(id) };
  }

  @Patch("banners/:id")
  @Permissions("content.update")
  async updateBanner(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(bannerUpdateBodySchema)) body: Partial<BannerBody>,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.updateBanner(id, body, user, req.ip) };
  }

  @Delete("banners/:id")
  @Permissions("content.delete")
  async deleteBanner(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.deleteBanner(id, user, req.ip) };
  }

  // ── Settings ────────────────────────────────────────────────────────────

  @Get("settings")
  @Permissions("content.read")
  async listSettings() {
    return { success: true, data: await this.content.listSettings() };
  }

  @Get("settings/:key")
  @Permissions("content.read")
  async getSetting(@Param("key") key: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.content.getSetting(key, user) };
  }

  /** The value is replaced wholesale — a settings key is one JSON document. */
  @Put("settings/:key")
  @Permissions("content.update")
  async setSetting(
    @Param("key") key: string,
    @Body(new ZodValidationPipe(settingValueBodySchema)) body: SettingValueBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.setSetting(key, body.value, user, req.ip) };
  }

  @Delete("settings/:key")
  @Permissions("content.delete")
  async deleteSetting(
    @Param("key") key: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return { success: true, data: await this.content.deleteSetting(key, user, req.ip) };
  }
}
