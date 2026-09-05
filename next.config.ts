import type { NextConfig } from "next";
const config: NextConfig = {
  output: "export",
  poweredByHeader: false,
  devIndicators: false,
  logging: false,
  images: { unoptimized: true },
};
export default config;
