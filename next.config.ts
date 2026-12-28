import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: "/pwa/offline",
        destination: "/pwa/offline.html",
      },
    ];
  },
};

export default nextConfig;
