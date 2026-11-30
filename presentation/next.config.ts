import type { NextConfig } from "next";

// Static export: `npm run build` writes plain HTML/JS to out/, no server needed.
const config: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,
  devIndicators: false,
};

export default config;
