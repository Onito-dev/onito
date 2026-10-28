import { notFound, permanentRedirect } from 'next/navigation';
import { getGame } from '@/src/lib/catalog-data';
import { catalogPath } from '@/src/lib/storefront-paths';

export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const game = await getGame((await params).slug);
  if (!game) notFound();
  permanentRedirect(game.preorderCampaign?.slug
    ? catalogPath('kickstarter', { id: game.preorderCampaign.id, slug: game.preorderCampaign.slug })
    : catalogPath('shop', game));
}
