'use client';

import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '../context/AuthContext';
import { safeToolsReturn } from '../lib/tools-return';

/** Return after either a fresh sign-in or restoration of an existing session. */
export function ProfileToolsReturn() {
  const { isAuthenticated, loading } = useAuth();
  const returnTo = useSearchParams().get('returnTo');

  useEffect(() => {
    if (loading || !isAuthenticated) return;
    const destination = safeToolsReturn(returnTo, window.location.origin);
    // Tools is a separate Next.js app; load its document through the proxy.
    if (destination) window.location.replace(destination);
  }, [isAuthenticated, loading, returnTo]);

  return null;
}
