'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import App, { type StorefrontRoute } from '@/src/App';
import type { StorefrontCatalog } from '@/src/lib/catalog-data';

/** Persistent data/checkout controller for the production storefront layout. */
export function StorefrontRuntime({ children, initialCatalog }: { children: React.ReactNode; initialCatalog?: StorefrontCatalog }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [section, slug] = pathname.slice(1).split('/');
  const filter = params.get('type');
  const route: StorefrontRoute = section === 'search' ? { view: 'shop', search: params.get('q') || '', searchFilter: filter === 'products' || filter === 'campaigns' || filter === 'publishers' ? filter : 'all', searchPage: Math.max(1, Number(params.get('page')) || 1) }
    : section === 'checkout' ? { view: 'checkout' }
    : section === 'shop' ? { view: 'shop', gameSlug: slug && decodeURIComponent(slug) }
    : section === 'categories' ? { view: 'shop', category: slug && decodeURIComponent(slug) }
    : section === 'kickstarter' ? { view: 'kickstarter', campaignSlug: slug && decodeURIComponent(slug) }
    : section === 'vendors' ? { view: 'vendors', vendorSlug: slug && decodeURIComponent(slug) }
    : section === 'orders' ? { view: 'orders', orderId: slug }
    : ['profile', 'account', 'login', 'register'].includes(section) ? { view: 'profile' }
    : { view: 'home' };
  return <App designPreview storefrontBasePath="" route={route} initialCatalog={initialCatalog}>{children}</App>;
}
