import { StorefrontRuntime } from '@/src/components/StorefrontRuntime';
import { getCatalog, type StorefrontCatalog } from '@/src/lib/catalog-data';

export const dynamic = 'force-dynamic';

export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
  let catalog: StorefrontCatalog | undefined;
  try { catalog = await getCatalog(); } catch { /* The controller offers a retry on catalog failure. */ }
  return <StorefrontRuntime initialCatalog={catalog}>{children}</StorefrontRuntime>;
}
