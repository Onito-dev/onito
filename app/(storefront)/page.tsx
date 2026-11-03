import StorefrontPage from '@/src/components/StorefrontPage';
import { pageMetadata } from '@/src/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata = pageMetadata("خرید بردگیم و پیش‌خرید بازی رومیزی | اونیتو", "فروشگاه تخصصی بازی‌های رومیزی و پیش‌خرید جمعی بردگیم با مشخصات کامل بازی‌ها و شرایط پرداخت اقساطی.", "/");

export default function Page() {
  return <StorefrontPage route={{ view: 'home' }} />;
}
