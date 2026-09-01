import App from '../../../src/App';

type PageProps = { params: Promise<{ slug: string }> };

export default async function VendorPage({ params }: PageProps) {
  const { slug } = await params;
  return <App route={{ view: 'vendors', vendorSlug: slug }} />;
}
