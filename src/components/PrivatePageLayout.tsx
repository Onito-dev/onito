import type { ReactNode } from 'react';

/** Shared shell for pages that should never appear in public search results. */
export default function PrivatePageLayout({ children }: { children: ReactNode }) {
  return children;
}
