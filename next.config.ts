import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Keep the storefront proxy out of the panel builds in this workspace.
  pageExtensions: ['tsx', 'ts', 'jsx', 'js', 'mts'],
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'api.onito.ir', pathname: '/api/v1/uploads/**' },
      { protocol: 'https', hostname: 'onito.ir', pathname: '/wp-content/**' },
      { protocol: 'https', hostname: 'images.unsplash.com', pathname: '/**' },
    ],
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 2592000,
  },
  async redirects() {
    const origin = new URL(process.env.SITE_URL || 'https://onito.ir');
    return [{
      source: '/:path*',
      has: [{ type: 'host', value: `www.${origin.hostname}` }],
      destination: `${origin.origin}/:path*`,
      permanent: true,
    }, {
      source: '/sitemap_index.xml',
      destination: '/sitemap.xml',
      permanent: true,
    }];
  },
  async headers() {
    return [{
      source: '/api/:path*',
      headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
    }];
  },
  // @onito/logger ships raw TypeScript (see packages/logger/package.json), so
  // it must be compiled with the app instead of being treated as an external
  // prebuilt module.
  transpilePackages: ['@onito/logger', '@onito/rich-text'],
  // Arena previews are served through a sandbox subdomain during development.
  allowedDevOrigins: ['*.e2b.app'],
  // Docker builds set NEXT_OUTPUT=standalone to emit .next/standalone
  // (self-contained server.js); local dev/build stays unchanged.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone' as const }
    : {}),
};

export default nextConfig;
