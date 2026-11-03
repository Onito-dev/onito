import { Controller, Get, Param, Query } from "@nestjs/common";
import { CatalogService } from "./catalog.service";

/**
 * Public storefront catalog — no auth guard. Serves the store's rich shapes
 * merged from the `payload` column so the Next.js storefront can render
 * directly from the backend.
 */
@Controller("v1/catalog")
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('posts')
  async posts() { return { success: true, data: await this.catalog.listPosts() }; }

  @Get('posts/:slug')
  async post(@Param('slug') slug: string) { return { success: true, data: await this.catalog.getPost(slug) }; }

  @Get('pages')
  async pages() { return { success: true, data: await this.catalog.listPages() }; }

  @Get('pages/:slug')
  async page(@Param('slug') slug: string) { return { success: true, data: await this.catalog.getPage(slug) }; }

  @Get("home-hero")
  async homeHero() { return { success: true, data: await this.catalog.homeHero() }; }

  @Get("search")
  async search(@Query("q") q?: string, @Query("page") page?: string, @Query("limit") limit?: string) {
    return { success: true, data: await this.catalog.search(q, page, limit) };
  }

  @Get("products")
  async products() {
    return { success: true, data: await this.catalog.listProducts() };
  }

  @Get("products/:slug")
  async product(@Param("slug") slug: string) {
    return { success: true, data: await this.catalog.getProduct(slug) };
  }

  @Get("publishers")
  async publishers() {
    return { success: true, data: await this.catalog.listPublishers() };
  }

  @Get("publishers/:slug")
  async publisher(@Param("slug") slug: string) {
    return { success: true, data: await this.catalog.getPublisher(slug) };
  }

  @Get("campaigns")
  async campaigns() {
    return { success: true, data: await this.catalog.listCampaigns() };
  }

  @Get("campaigns/:slug")
  async campaign(@Param("slug") slug: string) {
    return { success: true, data: await this.catalog.getCampaign(slug) };
  }

  /**
   * ACTIVE purchasable addons of a product (by slug or id) — powers the
   * optional add-ons list on the campaign pre-order page.
   */
  @Get("products/:slug/addons")
  async productAddons(@Param("slug") slug: string) {
    return { success: true, data: await this.catalog.listProductAddons(slug) };
  }
}
