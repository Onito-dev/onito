import Link from 'next/link';
import type { ReactNode } from 'react';
import { breadcrumbSchema, jsonLd } from '../lib/seo';

export default function ContentShell({ title, children, crumbs = [] }: { title: string; children: ReactNode; crumbs?: Array<{ name: string; path: string }> }) {
  const items = [{ name: 'خانه', path: '/' }, ...crumbs];
  return <>
    <header className="border-b border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] px-5 py-5">
      <nav aria-label="منوی اصلی" className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 text-sm font-bold">
        <Link href="/" className="text-xl text-violet-700">اونیتو</Link>
        <Link href="/shop">فروشگاه</Link><Link href="/kickstarter">پیش‌خرید</Link>
        <Link href="/categories">دسته‌بندی‌ها</Link><Link href="/blog">مجله</Link><Link href="/pages">راهنمای فروشگاه</Link>
      </nav>
    </header>
    <main className="mx-auto max-w-6xl px-5 py-8 space-y-7">
      <nav aria-label="مسیر صفحه" className="flex flex-wrap gap-2 text-sm text-[var(--cs-text-muted)]">
        {items.map((item, index) => <span key={item.path}>{index > 0 && <span aria-hidden="true"> / </span>}<Link href={item.path}>{item.name}</Link></span>)}
      </nav>
      <h1 className="text-2xl font-black sm:text-3xl">{title}</h1>
      {children}
    </main>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema(items)) }} />
  </>;
}
