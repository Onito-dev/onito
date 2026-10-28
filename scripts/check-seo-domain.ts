import 'reflect-metadata';
import assert from 'node:assert/strict';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ProductsService } from '../apps/backend/src/products/products.service';
import { CatalogService } from '../apps/backend/src/catalog/catalog.service';
import { ContentService } from '../apps/backend/src/content/content.service';
import { analyzeProductSeo, productSeoPreview, seoImageUrl } from '../packages/shared-types/src/seo';
import { formatGameRange } from '../src/lib/utils';
import { updateProductBodySchema } from '../packages/shared-types/src';

// Service boundaries use an in-memory repository. No user database, tokens or network.
async function main() {
  const actor = { id: 'admin', roles: ['admin'], permissions: [] };
  const id = '12345678-1234-1234-1234-123456789abc';
  let record: any = {
    id, slug: 'original', publisherId: 'publisher', status: 'active', titleFa: 'بازی آزمایشی',
    priceToman: 500, minPlayers: 2, maxPlayers: 4, minPlaytimeMin: 30, maxPlaytimeMin: 90,
    categoryNames: [], mechanismNames: [], publisher: { status: 'active' },
    inventory: null, paymentPlans: [], campaigns: [], payload: { titleFa: 'نام قدیمی', credentials: 'private' },
  };
  const aliases = new Map<string, string>([['original', id], ['reserved', 'another-product']]);
  const auditEntries: any[] = [];
  const prisma: any = {
    product: {
      findUnique: async ({ where }: any) => {
        if (where.id) assert.match(where.id, /^[a-f\d-]{36}$/i, 'slugs must never be queried as UUIDs');
        return where.id === id || where.slug === record.slug ? { ...record } : null;
      },
      create: async ({ data }: any) => ({ ...record, ...data, categoryNames: data.categoryNames, mechanismNames: data.mechanismNames }),
      update: async ({ data }: any) => (record = { ...record, ...data }),
    },
    productSlug: {
      findUnique: async ({ where }: any) => aliases.has(where.slug) ? { slug: where.slug, productId: aliases.get(where.slug) } : null,
      create: async ({ data }: any) => { aliases.set(data.slug, data.productId); return data; },
      upsert: async ({ where, create }: any) => { if (!aliases.has(where.slug)) aliases.set(where.slug, create.productId); },
    },
    productPaymentPlan: { findMany: async () => [] },
    approvalRequest: { updateMany: async () => ({ count: 0 }) },
    publisher: { findUnique: async () => null },
    campaign: { findUnique: async () => null },
    blogPost: {
      findMany: async (query: any) => { publicQueries.push(query); return []; },
      findFirst: async (query: any) => { publicQueries.push(query); return null; },
      findUnique: async () => ({ id: 'post', slug: 'published', status: 'published' }),
    },
    page: {
      findMany: async (query: any) => { publicQueries.push(query); return []; },
      findFirst: async (query: any) => { publicQueries.push(query); return null; },
      findUnique: async () => ({ id: 'page', slug: 'guide', status: 'published' }),
    },
    $transaction: async (callback: any) => callback(prisma),
  };
  const audit: any = { write: async (entry: any) => auditEntries.push(entry) };
  const products = new ProductsService(prisma, audit);
  await assert.rejects(products.create({ slug: 'bad', minPlayers: 5, maxPlayers: 2 } as any, actor), BadRequestException);
  await assert.rejects(products.update(id, { maxPlaytimeMin: 10 }, actor), BadRequestException);
  await assert.rejects(products.update(id, { minPlayers: 7 }, actor), BadRequestException);
  await assert.rejects(products.update(id, { minPlayers: 7 }, { ...actor, roles: ['publisher'], publisherId: 'other' }), ForbiddenException);
  await assert.rejects(products.update(id, { slug: 'reserved' }, actor), ConflictException);
  assert.equal(record.slug, 'original', 'a conflicting alias must not modify the product');
  const result = await products.update(id, {
    slug: 'current', seoTitle: 'عنوان اختصاصی', seoDescription: 'توضیح اختصاصی',
    ogImageUrl: 'https://onito.ir/product.jpg', categories: ['خانوادگی', 'خانوادگی'], mechanisms: ['مدیریت دست'],
  }, actor);
  assert.equal(result.seoTitle, 'عنوان اختصاصی');
  assert.deepEqual(result.categories, ['خانوادگی']);
  assert.deepEqual(result.mechanisms, ['مدیریت دست']);
  assert.equal(aliases.get('original'), id);
  assert.equal(aliases.get('current'), id);
  assert(auditEntries.some(entry => entry.action === 'UPDATE_PRODUCT'));
  await products.update(id, { seoTitle: null, categories: [] }, actor);
  assert.equal(record.seoTitle, null);
  assert.deepEqual(record.categoryNames, []);

  const publicQueries: any[] = [];
  const catalog = new CatalogService(prisma, { policy: async () => ({ enabled: false, percent: 0 }) } as any);
  const aliasResult = await catalog.getProduct('original');
  assert.equal(aliasResult.slug, 'current');
  assert.equal(aliasResult.titleFa, record.titleFa, 'editable columns override frozen payload');
  assert.equal(aliasResult.credentials, undefined);
  for (const lookup of [() => catalog.getProduct('missing'), () => catalog.getPublisher('missing'), () => catalog.getCampaign('missing'), () => catalog.listProductAddons('missing')]) {
    await assert.rejects(lookup(), NotFoundException);
  }
  record.status = 'draft';
  await assert.rejects(catalog.getProduct('original'), NotFoundException);
  record.status = 'active'; record.publisher.status = 'closed';
  await assert.rejects(catalog.getProduct('original'), NotFoundException);
  await catalog.listPosts();
  await assert.rejects(catalog.getPost('draft'), NotFoundException);
  await catalog.listPages();
  await assert.rejects(catalog.getPage('draft'), NotFoundException);
  assert(publicQueries.every(query => query.where.status === 'published'));
  assert(publicQueries.slice(0, 2).every(query => query.where.OR.some((branch: any) => branch.publishedAt?.lte instanceof Date)));
  const content = new ContentService(prisma, audit);
  await assert.rejects(content.createPage({ slug: 'shop' } as any, actor), BadRequestException);
  await assert.rejects(content.updatePage('page', { slug: 'changed' }, actor), BadRequestException);
  await assert.rejects(content.updatePost('post', { slug: 'changed' }, actor), BadRequestException);

  const incomplete = { id: 'a', titleFa: 'بازي كارت', status: 'active', minPlaytimeMin: 60, maxPlaytimeMin: 10 };
  const other = { ...incomplete, id: 'b', titleFa: 'بازی کارت' };
  const issues = analyzeProductSeo(incomplete, [incomplete, other]);
  for (const code of ['image', 'body', 'slug', 'categories', 'mechanisms', 'price', 'playtime', 'duplicate-title']) {
    assert(issues.some(issue => issue.code === code), `missing issue ${code}`);
  }
  assert.equal(productSeoPreview({ titleFa: 'بازی', seoTitle: 'عنوان من', seoDescription: '<b>توضیح</b>' }).title, 'عنوان من');
  assert.equal(productSeoPreview({ seoDescription: '<b>توضیح</b>' }).description, 'توضیح');
  assert.equal(formatGameRange(60, 10, 'دقیقه'), 'ثبت نشده');
  assert.equal(formatGameRange(undefined, 4, 'نفر'), 'ثبت نشده');
  assert.equal(formatGameRange(4, 4, 'نفر'), '۴ نفر');
  assert.equal(seoImageUrl('http://[invalid', 'https://onito.ir'), undefined);
  assert.equal(seoImageUrl('javascript:alert(1)', 'https://onito.ir'), undefined);
  assert.equal(seoImageUrl('/cover.jpg', 'https://onito.ir'), 'https://onito.ir/cover.jpg');
  assert(updateProductBodySchema.safeParse({ slug: 'بازی-فارسی' }).success);
  assert(!updateProductBodySchema.safeParse({ slug: '../shop' }).success);
  console.log('SEO domain checks passed: content persistence, ranges, slug history, publication, access and editorial report.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
