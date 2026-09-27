import { StorefrontLoading } from '@/src/components/StorefrontLoading';

/**
 * Route-level loading UI. Next renders this while a page segment is loading, so
 * clicking a nav item swaps in visible feedback immediately instead of leaving
 * the previous page on screen until the new one is ready.
 */
export default function RootLoading() {
  return <StorefrontLoading />;
}
