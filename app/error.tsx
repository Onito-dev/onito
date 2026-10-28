'use client';

import Link from 'next/link';

export default function StoreError({ reset }: { reset: () => void }) {
  return <main dir="rtl" className="mx-auto max-w-xl px-6 py-24 text-center space-y-5">
    <h1 className="text-2xl font-black">دریافت اطلاعات موقتاً ممکن نیست</h1>
    <p>لطفاً دوباره تلاش کنید.</p>
    <button onClick={reset} className="rounded-xl bg-violet-700 px-6 py-3 text-white">تلاش مجدد</button>
    <Link className="block underline" href="/">صفحه اصلی</Link>
  </main>;
}
