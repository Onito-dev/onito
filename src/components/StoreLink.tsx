'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';

/** Preserve navigation feedback while retaining native links and modified clicks. */
export function StoreLink({ onSelect, children, ...props }: Omit<ComponentProps<typeof Link>, 'onNavigate' | 'onSelect'> & { onSelect?: () => void }) {
  if (props['aria-disabled'] === true) return <span className={props.className} aria-disabled="true">{children}</span>;
  return <Link prefetch={false} {...props} onNavigate={onSelect ? (event) => {
    event.preventDefault();
    onSelect();
  } : undefined}>{children}</Link>;
}
