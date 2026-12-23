import { Panel } from '@/community/screen';
import { notFound } from 'next/navigation';

const sections = ['ai', 'schedule', 'games', 'articles', 'bgg', 'music', 'rewards', 'sessions', 'scoring', 'shelf', 'audit', 'inventory', 'creators', 'studio'];
const documentId = /^(new|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export default async function Page({ params, searchParams }: { params: Promise<{ section?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const segments = (await params).section ?? [];
  const [section, item] = segments;
  if (section && !sections.includes(section)) notFound();
  if (segments.length > 2) notFound();
  if (item) {
    const isEditor = (section === 'games' || section === 'articles') && documentId.test(item);
    const isGameImport = section === 'games' && item === 'import';
    if (!isEditor && !isGameImport) notFound();
  }
  const query = section === 'studio' ? await searchParams : {};
  return <Panel segments={segments} game={typeof query.game === 'string' ? query.game : undefined}
    edition={typeof query.editionId === 'string' ? query.editionId : undefined}/>;
}
