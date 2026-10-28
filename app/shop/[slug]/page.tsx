import StorefrontPage from '@/src/components/StorefrontPage';
import { gameMetadata } from '@/src/lib/public-metadata';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return gameMetadata((await params).slug);
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  return <StorefrontPage route={{ view: 'shop', gameSlug: slug }} />;
}
