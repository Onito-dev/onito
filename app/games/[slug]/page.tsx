import App from '../../../src/App';

type PageProps = { params: Promise<{ slug: string }> };

/** Backward-compatible game-detail URL. */
export default async function GamePage({ params }: PageProps) {
  const { slug } = await params;
  return <App route={{ view: 'games', gameSlug: slug }} />;
}
