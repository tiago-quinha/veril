import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdf-parse"],
  // Addresses used before the rename: bookmarks, home screen shortcuts, sent notifications and old download links.
  async redirects() {
    return [
      { source: "/leger-ai", destination: "/veril-ai", permanent: true },
      { source: "/downloads/leger-os.apk", destination: "/downloads/veril-latest.apk", permanent: true },
      { source: "/downloads/leger-os-debug.apk", destination: "/downloads/veril-latest.apk", permanent: true },
    ];
  },
  // Tabs still open on the previous version keep calling the old API path.
  async rewrites() {
    return [{ source: "/api/leger-ai/:path*", destination: "/api/veril-ai/:path*" }];
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion", "recharts", "@base-ui/react"],
  },
};

export default nextConfig;
