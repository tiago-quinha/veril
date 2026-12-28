import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdf-parse"],
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion", "recharts", "@base-ui/react"],
  },
};

export default nextConfig;
