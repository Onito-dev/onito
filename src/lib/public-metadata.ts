import { notFound } from 'next/navigation';
import { getCampaign, getGame, getVendor } from './catalog-data';
import { catalogPath } from './storefront-paths';
import { pageMetadata } from './seo';
import { productSeoPreview, seoIsNoindex } from '@onito/shared-types/seo';

export async function gameMetadata(slug: string) {
  const game = await getGame(slug);
  if (!game) notFound();
  const preview = productSeoPreview(game);
  const path = game.preorderCampaign?.slug ? catalogPath('kickstarter', { id: game.preorderCampaign.id, slug: game.preorderCampaign.slug }) : catalogPath('shop', game);
  return pageMetadata(preview.title, preview.description,
    path, game.ogImageUrl || (!game.images.cover.includes('placeholder') ? game.images.cover : undefined),
    { index: !seoIsNoindex(game.robots) });
}

export async function campaignMetadata(slug: string) {
  const campaign = await getCampaign(slug);
  if (!campaign) notFound();
  return pageMetadata(campaign.game?.seoTitle?.trim() || `پیش‌خرید ${campaign.titleFa} | اونیتو`, campaign.game?.seoDescription?.trim() || campaign.summaryFa || campaign.storyFa,
    catalogPath('kickstarter', campaign), campaign.game?.ogImageUrl || (!campaign.heroBanner.includes('placeholder') ? campaign.heroBanner : undefined),
    { index: !seoIsNoindex(campaign.game?.robots) });
}

export async function vendorMetadata(slug: string) {
  const vendor = await getVendor(slug);
  if (!vendor) notFound();
  return pageMetadata(`بازی‌های ${vendor.nameFa} | اونیتو`, vendor.descriptionFa || `معرفی ناشر ${vendor.nameFa} و بازی‌های رومیزی آن در اونیتو.`,
    catalogPath('vendors', vendor), !vendor.logo.includes('placeholder') ? vendor.logo : undefined);
}
