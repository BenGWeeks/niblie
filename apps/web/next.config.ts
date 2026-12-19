import type { NextConfig } from "next";
import path from "node:path";
import { publicAppURL } from "./src/lib/app-url";

const root = path.resolve(__dirname, "../..");
const appAddress = publicAppURL();
const nextConfig: NextConfig = {
  allowedDevOrigins: appAddress ? [appAddress.hostname] : [],
  distDir: process.env.NIBLIE_NEXT_DIST_DIR ?? ".next",
  outputFileTracingRoot: root,
  turbopack: {
    root,
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  poweredByHeader: false,
  devIndicators: false,
};
export default nextConfig;
