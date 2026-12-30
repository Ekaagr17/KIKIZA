import type { NextConfig } from "next";

const apiInternalUrl = (
  process.env.KIKIZA_API_INTERNAL_URL?.trim() || "http://127.0.0.1:8000"
).replace(/\/$/, "");

const enableHsts =
  process.env.VERCEL === "1" || process.env.KIKIZA_ENABLE_HSTS === "true";

const isDev = process.env.NODE_ENV === "development";

const contentSecurityPolicy = [
  "default-src 'self'",
  // React 19 DevTools uses eval() in development only. Pyodide WASM needs 'wasm-unsafe-eval' + jsdelivr.
  isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net"
    : "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self' https://cdn.jsdelivr.net",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  ...(enableHsts
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  transpilePackages: ["@kikiza/contracts"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  rewrites() {
    // Under Vercel Services, top-level vercel.json routes /api/v1/* directly to the
    // backend service and injects KIKIZA_API_INTERNAL_URL as a private SSR binding.
    if (
      process.env.VERCEL === "1" &&
      process.env.KIKIZA_ENABLE_NEXT_REWRITE !== "true"
    ) {
      return [];
    }
    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiInternalUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
