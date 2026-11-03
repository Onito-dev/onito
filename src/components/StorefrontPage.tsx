import type { StorefrontRoute } from '../App';
import DesignPreview from '@/app/design-preview/preview';
import { getGame, getCampaign, getVendor, getPublicReviews } from '../lib/catalog-data';
import { notFound, permanentRedirect } from 'next/navigation';
import { catalogPath, categorySlug } from '../lib/storefront-paths';
import { breadcrumbSchema, jsonLd } from '../lib/seo';
import { generateGameSchemaJsonLd, generateCampaignSchemaJsonLd } from '../lib/utils';
import { siteUrl } from '../lib/site-config';
import { routeSlug } from '../lib/route-slug';
import { backendFetch } from '../lib/backend-proxy';
import type { HeroConfig } from '../lib/home-hero';

export default async function StorefrontPage({ route }: { route: StorefrontRoute }) {
  route = {
    ...route,
    ...(route.gameSlug ? { gameSlug: routeSlug(route.gameSlug) } : {}),
    ...(route.campaignSlug ? { campaignSlug: routeSlug(route.campaignSlug) } : {}),
    ...(route.vendorSlug ? { vendorSlug: routeSlug(route.vendorSlug) } : {}),
  };
  const game = route.gameSlug ? await getGame(route.gameSlug) : null;
  const campaign = route.campaignSlug ? await getCampaign(route.campaignSlug) : null;
  const vendor = route.vendorSlug ? await getVendor(route.vendorSlug) : null;
  if ((route.gameSlug && !game) || (route.campaignSlug && !campaign) || (route.vendorSlug && !vendor)) notFound();
  if (game?.preorderCampaign?.slug) permanentRedirect(catalogPath('kickstarter', { id: game.preorderCampaign.id, slug: game.preorderCampaign.slug }));
  if (game && route.gameSlug !== game.slug) permanentRedirect(catalogPath('shop', game));
  if (campaign && route.campaignSlug !== campaign.slug) permanentRedirect(catalogPath('kickstarter', campaign));
  if (vendor && route.vendorSlug !== vendor.slug) permanentRedirect(catalogPath('vendors', vendor));
  let hero: HeroConfig | null = null;
  if (route.view === 'home') {
    try { hero = (await backendFetch<{ data: HeroConfig | null }>('/api/v1/catalog/home-hero')).data; } catch { /* Preserve the default hero if the backend is unavailable. */ }
  }
  const reviews = game ? await getPublicReviews(game.id) : undefined;
  const items = [{ name: 'خانه', path: '/' }];
  const schemas: unknown[] = [];
  if (route.search !== undefined) {
    items.push({ name: 'جستجو', path: '/search' });
  } else if (game) {
    items.push({ name: 'فروشگاه', path: '/shop' }, { name: game.titleFa, path: catalogPath('shop', game) });
    schemas.push(generateGameSchemaJsonLd(reviews ? { ...game, rating: reviews.summary.averageRating, reviewsCount: reviews.summary.reviewsCount } : game, game.vendor, siteUrl()));
  } else if (campaign) {
    items.push({ name: 'پیش‌خرید', path: '/kickstarter' }, { name: campaign.titleFa, path: catalogPath('kickstarter', campaign) });
    schemas.push(generateCampaignSchemaJsonLd(campaign, campaign.game, campaign.vendor, siteUrl()));
  } else if (vendor) {
    items.push({ name: 'ناشران', path: '/vendors' }, { name: vendor.nameFa, path: catalogPath('vendors', vendor) });
  } else if (route.category) {
    items.push({ name: 'دسته‌بندی‌ها', path: '/categories' }, { name: route.category, path: `/categories/${encodeURIComponent(categorySlug(route.category))}` });
  } else if (route.view === 'home') {
    schemas.push({ '@context': 'https://schema.org', '@type': 'Organization', name: 'اونیتو', url: siteUrl(), logo: siteUrl('/brand/onito-mark.png') });
    schemas.push({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'اونیتو', url: siteUrl(), inLanguage: 'fa-IR' });
  }
  if (items.length > 1) schemas.push(breadcrumbSchema(items));
  return <>
    {schemas.map((schema, index) => <script key={index} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(schema) }} />)}
    <DesignPreview hero={hero} productPage={!!game} initialGame={game && reviews ? { ...game, rating: reviews.summary.averageRating, reviewsCount: reviews.summary.reviewsCount } : game ?? undefined} initialReviews={reviews} campaignsPage={route.view === 'kickstarter'} vendorsPage={route.view === 'vendors'} vendorSlug={vendor?.slug} catalogMode={route.search !== undefined ? 'search' : route.category ? 'category' : route.view === 'shop' || route.view === 'games' ? 'shop' : undefined} catalogCategory={route.category || ''} initialQuery={route.search || ''} />
  </>;
}
