import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // @onito/logger ships raw TypeScript (see packages/logger/package.json), so
  // it must be compiled with the app instead of being treated as an external
  // prebuilt module.
  transpilePackages: ['@onito/logger'],
  // Arena previews are served through a sandbox subdomain during development.
  allowedDevOrigins: ['*.e2b.app'],
  // Docker builds set NEXT_OUTPUT=standalone to emit .next/standalone
  // (self-contained server.js); local dev/build stays unchanged.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone' as const }
    : {}),
};

export default nextConfig;
