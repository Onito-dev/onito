import StorefrontPage from '@/src/components/StorefrontPage';
import { pageMetadata } from '@/src/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata = pageMetadata("خرید بازی رومیزی و بردگیم | فروشگاه اونیتو", "قیمت و موجودی بازی‌های رومیزی؛ انتخاب بردگیم با بررسی تعداد بازیکن، زمان بازی، ویژگی‌ها و شرایط خرید.", "/shop");

export default function Page() {
  return <StorefrontPage route={{ view: 'shop' }} />;
}
