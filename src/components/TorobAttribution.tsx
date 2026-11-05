'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Store only the signed server receipt; attribution failure never blocks navigation. */
export function TorobAttribution() {
  const pathname = usePathname();
  useEffect(() => {
    const clid = new URL(window.location.href).searchParams.get('torob_clid');
    if (!clid || !/^[A-Za-z0-9_-]{1,200}$/.test(clid)) return;
    void fetch('/api/torob-attribution', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clid }), keepalive: true }).catch(() => undefined);
  }, [pathname]);
  return null;
}
