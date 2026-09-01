import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Arena previews are served through a sandbox subdomain during development.
  allowedDevOrigins: ['*.e2b.app'],
};

export default nextConfig;
