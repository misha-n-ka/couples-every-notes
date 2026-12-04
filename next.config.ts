import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  distDir: process.env.PHASE2_TEST === "1" ? ".next/phase2" : undefined,
  logging: { incomingRequests: false },
  async headers() {
    const referrerPolicy = { key: "Referrer-Policy", value: "no-referrer" }
    return [
      { source: "/", headers: [referrerPolicy] },
      { source: "/api/auth/:path*", headers: [referrerPolicy] },
      { source: "/pair/accept", headers: [referrerPolicy] },
    ]
  },
}

export default nextConfig
