import App from '../../../src/App';

type PageProps = { params: Promise<{ slug: string }> };

export default async function KickstarterCampaignPage({ params }: PageProps) {
  const { slug } = await params;
  return <App route={{ view: 'kickstarter', campaignSlug: slug }} />;
}
