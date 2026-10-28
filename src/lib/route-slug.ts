import 'server-only';
import { notFound } from 'next/navigation';

/** Next route params can contain percent-encoded Unicode; decode exactly once. */
export function routeSlug(value: string): string {
  try { return decodeURIComponent(value); } catch { notFound(); }
}
