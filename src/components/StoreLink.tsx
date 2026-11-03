'use client';

import Link from 'next/link';
import { createContext, useContext, type ComponentProps } from 'react';

export const StoreLinkPrefix = createContext('');

/** Preserve navigation feedback while retaining native links and modified clicks. */
export function StoreLink({ onSelect, children, ...props }: Omit<ComponentProps<typeof Link>, 'onNavigate' | 'onSelect'> & { onSelect?: () => void }) {
  const prefix = useContext(StoreLinkPrefix);
  const href = prefix && typeof props.href === 'string' && props.href.startsWith('/') && !props.href.startsWith('//') && !props.href.startsWith(prefix) ? `${prefix}${props.href === '/' ? '' : props.href}` : props.href;
  if (props['aria-disabled'] === true) return <span className={props.className} aria-disabled="true">{children}</span>;
  return <Link prefetch={false} {...props} href={href} onNavigate={onSelect ? (event) => {
    event.preventDefault();
    onSelect();
  } : undefined}>{children}</Link>;
}
