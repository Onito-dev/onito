import StorefrontPage from '@/src/components/StorefrontPage';
import { pageMetadata } from '@/src/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata = pageMetadata("ناشران بازی رومیزی و بردگیم | اونیتو", "ناشران همکار اونیتو، معرفی بازی‌ها و کمپین‌های پیش‌خرید هر ناشر بازی رومیزی.", "/vendors");

export default function Page() {
  return <StorefrontPage route={{ view: 'vendors' }} />;
}
