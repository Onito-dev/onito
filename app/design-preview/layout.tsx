import { Suspense } from 'react';
import { LivePreviewRouter } from './live/live-preview-router';
export default function Layout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<p role="status">در حال آماده‌سازی فروشگاه…</p>}><LivePreviewRouter>{children}</LivePreviewRouter></Suspense>;
}
