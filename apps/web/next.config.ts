import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  distDir: process.env.NIBLIE_NEXT_DIST_DIR ?? ".next",
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  poweredByHeader: false,
  devIndicators: false,
};
export default nextConfig;
