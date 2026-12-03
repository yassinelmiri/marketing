/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep Turbopack scoped to this app instead of the parent home directory.
  turbopack: {
    root: process.cwd(),
  },

  serverExternalPackages: ["@aws-sdk/client-s3"],

  poweredByHeader: false,
  // Images
  images: {
    unoptimized: true,
  },

  // Remove console logs in production
  compiler: {
    removeConsole: {
      exclude: ["error", "warn"],
    },
  },

  // Security Headers
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "X-Permitted-Cross-Domain-Policies",
            value: "none",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
