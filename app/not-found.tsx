import Link from 'next/link';

export default function NotFound() {
  return <main dir="rtl" className="mx-auto max-w-xl px-6 py-24 text-center space-y-5">
    <h1 className="text-2xl font-black">صفحه مورد نظر پیدا نشد</h1>
    <p>آدرس را بررسی کنید یا محصول مورد نظر را در فروشگاه پیدا کنید.</p>
    <Link href="/shop" className="inline-block rounded-xl bg-violet-700 px-6 py-3 text-white">رفتن به فروشگاه</Link>
  </main>;
}
