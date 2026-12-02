import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  output: "standalone",
  // Dev server and production builds must not share a dist dir: the deploy
  // pipeline runs `next build` while `next dev` is still starting, and the
  // race on a shared .next wedges the dev server at ~100% CPU. Builds keep
  // .next (package-standalone.mjs reads .next/standalone); dev uses .next-dev.
  distDir: process.env.NODE_ENV === "production" ? ".next" : ".next-dev",
  poweredByHeader: false,
  devIndicators: false,
  allowedDevOrigins: ["*.space-z.ai"],
};
export default nextConfig;
