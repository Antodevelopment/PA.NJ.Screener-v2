import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes:{"/api/owner":["./public/inventory.bin"]},
};

export default nextConfig;
