import PostalLabelsWorkspace from "@/components/PostalLabelsWorkspace";

export default async function PostalLabelsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PostalLabelsWorkspace productId={id} />;
}
