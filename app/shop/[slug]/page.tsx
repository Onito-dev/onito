import App from '../../../src/App';

type PageProps = { params: Promise<{ slug: string }> };

export default async function ShopGamePage({ params }: PageProps) {
  const { slug } = await params;
  return <App route={{ view: 'shop', gameSlug: slug }} />;
}
