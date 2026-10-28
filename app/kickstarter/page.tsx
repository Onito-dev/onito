import StorefrontPage from '@/src/components/StorefrontPage';
import { pageMetadata } from '@/src/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata = pageMetadata("پیش‌خرید بردگیم و کمپین‌های بازی رومیزی | اونیتو", "کمپین‌های پیش‌خرید بازی رومیزی، شرایط حمایت، مراحل تولید و پرداخت اقساطی در اونیتو.", "/kickstarter");

export default function Page() {
  return <StorefrontPage route={{ view: 'kickstarter' }} />;
}
