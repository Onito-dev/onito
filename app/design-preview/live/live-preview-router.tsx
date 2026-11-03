'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import App, { type StorefrontRoute } from '@/src/App';
export function LivePreviewRouter({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const parts = pathname.replace(/^\/design-preview\/?/, '').split('/');
  const [section, slug] = parts;
  const searchFilter = params.get('type');
  const route: StorefrontRoute = section === 'search' ? { view:'shop', search:params.get('q') || '', searchFilter: searchFilter==='products'||searchFilter==='campaigns'||searchFilter==='publishers' ? searchFilter : 'all', searchPage:Math.max(1,Number(params.get('page')) || 1) } : section === 'checkout' ? { view: 'checkout' }
    : section === 'shop' || section === 'product' || section === 'categories' ? { view: 'shop', gameSlug: section === 'shop' ? slug && decodeURIComponent(slug) : undefined }
    : section === 'kickstarter' ? { view: 'kickstarter', campaignSlug: slug && decodeURIComponent(slug) }
    : section === 'vendors' ? { view: 'vendors', vendorSlug: slug && decodeURIComponent(slug) }
    : section === 'orders' ? { view: 'orders', orderId: slug }
    : ['profile', 'account', 'login', 'register'].includes(section) ? { view: 'profile' } : { view: 'home' };
  return <App designPreview route={route}>{children}</App>;
}
