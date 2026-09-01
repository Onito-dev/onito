import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship raw TypeScript sources.
  transpilePackages: ["@onito/shared-types", "@onito/api-client"],
};

export default nextConfig;
