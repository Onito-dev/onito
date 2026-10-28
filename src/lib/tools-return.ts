/** Only same-origin Tools pages may be used as the post-login destination. */
export function safeToolsReturn(raw: string | null, origin: string): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u0020]/.test(raw)) return null;
  try {
    const url = new URL(raw, origin);
    if (url.origin !== origin || (url.pathname !== '/tools' && !url.pathname.startsWith('/tools/'))) return null;
    return url.pathname + url.search + url.hash;
  } catch { return null; }
}
