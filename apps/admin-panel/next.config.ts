import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship raw TypeScript sources.
  transpilePackages: ["@onito/shared-types", "@onito/api-client", "@onito/logger", "@onito/rich-text"],
  // Docker builds set NEXT_OUTPUT=standalone to emit .next/standalone
  // (self-contained server.js); local dev/build stays unchanged.
  // (The backend proxy lives in src/app/backend-api/[...path]/route.ts so its
  // target stays a RUNTIME env var — standalone rewrites would freeze it.)
  ...(process.env.NEXT_OUTPUT === "standalone"
    ? { output: "standalone" as const }
    : {}),
};

export default nextConfig;
