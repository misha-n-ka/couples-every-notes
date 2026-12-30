import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  output: process.env.DOCKER_STANDALONE === "1" ? "standalone" : undefined,
  poweredByHeader: false,
  distDir:
    process.env.PLAYWRIGHT_TEST === "1"
      ? ".next/playwright"
      : process.env.PHASE2_TEST === "1"
        ? ".next/phase2"
        : undefined,
  logging: { incomingRequests: false },
  // Dev-ресурсы (HMR, шрифты) должны работать при открытии приложения
  // и по 127.0.0.1, и по localhost — иначе hydration в браузере ломается.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ]
  },
}

export default nextConfig
