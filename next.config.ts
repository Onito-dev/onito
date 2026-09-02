import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Arena previews are served through a sandbox subdomain during development.
  allowedDevOrigins: ['*.e2b.app'],
  // Docker builds set NEXT_OUTPUT=standalone to emit .next/standalone
  // (self-contained server.js); local dev/build stays unchanged.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone' as const }
    : {}),
};

export default nextConfig;
