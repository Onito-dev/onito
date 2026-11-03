'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useContext, type ComponentProps } from 'react';
import { StoreLinkPrefix } from '@/src/components/StoreLink';

export function storefrontHref(href: string, base: string) {
  const path = href.replace(/^\/design-preview(?=\/|\?|#|$)/, base);
  return path || '/';
}
export function useStorefrontBase() { return useContext(StoreLinkPrefix); }
export function StorefrontLink({ href, ...props }: ComponentProps<typeof Link>) {
  const base = useStorefrontBase();
  return <Link {...props} href={typeof href === 'string' ? storefrontHref(href, base) : href} />;
}
export function useStorefrontRouter() {
  const router = useRouter();
  const base = useStorefrontBase();
  return {
    ...router,
    push: (href: string, options?: Parameters<typeof router.push>[1]) => router.push(storefrontHref(href, base), options),
    replace: (href: string, options?: Parameters<typeof router.replace>[1]) => router.replace(storefrontHref(href, base), options),
  };
}
