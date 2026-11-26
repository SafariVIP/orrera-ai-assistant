import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Baseline headers complement the request-specific nonce CSP generated in proxy.ts.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
  ...(isProd
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
    : []),
];

const nextConfig: NextConfig = {
  // Set only for isolated validation builds so they do not contend with `next dev`.
  distDir: process.env.NEXT_BUILD_DIST_DIR?.startsWith(".next-") ? process.env.NEXT_BUILD_DIST_DIR : ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
