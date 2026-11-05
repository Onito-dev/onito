import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
export const feedRequestSchema = z.union([
    z.object({ page_urls: z.array(z.string().url().max(1500)).min(1).max(1000) }).strict(),
    z.object({ page_uniques: z.array(z.string().min(1).max(200)).min(1).max(1000) }).strict(),
    z.object({ page: z.number().int().min(1).max(1000000), sort: z.enum(['date_added_desc', 'date_updated_desc']) }).strict(),
    z.object({ sort: z.literal('product_id_desc'), cursor: z.string().uuid().optional() }).strict(),
]);
export function parseFeedRequest(body: unknown) {
    const parsed = feedRequestSchema.safeParse(body);
    if (!parsed.success)
        throw new BadRequestException('Invalid product request; provide page_urls, page_uniques, or a supported sort and pagination.');
    return parsed.data;
}
export const feedInclude = { inventory: true, images: { orderBy: { sortOrder: 'asc' as const } }, publisher: true } satisfies Prisma.ProductInclude;
export const feedWhere = { status: 'active', publisher: { status: 'active' }, campaigns: { none: { status: 'active' } } } satisfies Prisma.ProductWhereInput;
type FeedProduct = Prisma.ProductGetPayload<{
    include: typeof feedInclude;
}>;
export function productUrl(storeUrl: string, product: {
    slug: string;
}) { return `${storeUrl}/shop/${encodeURIComponent(product.slug)}`; }
function absolute(value: string, storeUrl: string) {
    try {
        const url = new URL(value, storeUrl);
        return ['http:', 'https:'].includes(url.protocol) && url.href.length <= 1000 ? url.href : null;
    }
    catch {
        return null;
    }
}
export function mapTorobProduct(product: FeedProduct, storeUrl: string) {
    const availability = product.status === 'active' && !['out_of_stock', 'coming_soon'].includes(product.productType) &&
        (!product.inventory || product.inventory.currentStock - product.inventory.reservedStock > 0);
    const gallery = Array.isArray(product.galleryUrls) ? product.galleryUrls.filter((item): item is string => typeof item === 'string') : [];
    const image_links = [...new Set([product.coverUrl, ...product.images.map(image => image.url), ...gallery]
            .filter((item): item is string => Boolean(item)).map(item => absolute(item, storeUrl)).filter((item): item is string => Boolean(item)))];
    const spec: Record<string, string | number> = {};
    for (const [label, value] of [['حداقل بازیکن', product.minPlayers], ['حداکثر بازیکن', product.maxPlayers], ['حداقل سن', product.minAge], ['زبان', product.language], ['طراح', product.designer]] as const) {
        if (value != null)
            spec[label] = value;
    }
    return {
        page_unique: product.id, page_url: productUrl(storeUrl, product), product_group_id: product.id,
        title: product.titleFa.slice(0, 500), subtitle: product.titleEn?.slice(0, 500) || '',
        current_price: availability ? Number(product.priceToman) : 0,
        ...(product.originalPriceToman != null && product.originalPriceToman > product.priceToman ? { old_price: Number(product.originalPriceToman) } : {}),
        availability, image_links, spec,
        category_name: (Array.isArray(product.categoryNames) ? product.categoryNames.filter(item => typeof item === 'string').join('، ') : '').slice(0, 200),
        short_desc: (product.shortDescriptionFa || '').replace(/<[^>]*>/g, '').slice(0, 500),
        date_added: product.createdAt.toISOString(),
        date_updated: new Date(Math.max(product.updatedAt.getTime(), product.inventory?.updatedAt.getTime() || 0)).toISOString(),
    };
}
