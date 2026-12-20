import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // setAuthCookie receives the session token. Keep action arguments out of dev logs.
  logging: { serverFunctions: false },
  // Keep the isolated source snapshot immutable when browser tests start next dev.
  ...(process.env.CF_SOURCE_ROOT
    ? { agentRules: false, experimental: { agentUpgrade: false as const } }
    : {}),
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }
        ],
      },
    ];
  },
};

export default nextConfig;
