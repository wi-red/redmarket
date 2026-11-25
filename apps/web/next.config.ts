import { resolve } from "node:path";
import type { NextConfig } from "next";
import { STATIC_SECURITY_HEADERS } from "./src/lib/csp";
import { loadEnv } from "./src/lib/env";

const env = loadEnv();
const dev = env.NODE_ENV !== "production";

const toHeaders = (headers: Record<string, string>) =>
  Object.entries(headers).map(([key, value]) => ({ key, value }));

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: resolve(process.cwd(), "../.."),
  poweredByHeader: false,
  agentRules: false,
  reactStrictMode: true,
  images: { unoptimized: true },
  ...(dev ? { allowedDevOrigins: ["redmarket.test"] } : {}),
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${env.API_INTERNAL_URL}/api/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/_next/static/:path*",
        headers: toHeaders(STATIC_SECURITY_HEADERS),
      },
    ];
  },
};

export default config;
