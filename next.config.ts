import type { NextConfig } from "next";

/**
 * Deployment sub-path. Leave empty for local development ("/" root).
 * Set BASE_PATH=/BidSystemJI at build time for the production deployment.
 * The value is inlined at build time, so changing it requires a rebuild.
 */
const basePath = normalizeBasePath(process.env.BASE_PATH);

function normalizeBasePath(value: string | undefined): string {
  const trimmed = (value ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  const withSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  // Guard against mangled values (e.g. Git Bash rewriting "/BidSystemJI"
  // to "C:/Program Files/Git/BidSystemJI" — set MSYS_NO_PATHCONV=1).
  if (!/^(\/[A-Za-z0-9._~-]+)+$/.test(withSlash)) {
    throw new Error(`Invalid BASE_PATH "${value}". Expected something like "/BidSystemJI".`);
  }
  return withSlash;
}

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
];

const nextConfig: NextConfig = {
  basePath,
  // Exposed to client code that builds raw URLs (fetch, <a download>).
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: {
      // Server Actions only carry form data; file uploads use a Route Handler.
      bodySizeLimit: "1mb",
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
