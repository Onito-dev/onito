import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship raw TypeScript sources.
  transpilePackages: ["@onito/shared-types", "@onito/api-client"],
  // Docker builds set NEXT_OUTPUT=standalone to emit .next/standalone
  // (self-contained server.js); local dev/build stays unchanged.
  ...(process.env.NEXT_OUTPUT === "standalone"
    ? { output: "standalone" as const }
    : {}),
};

export default nextConfig;
