import type { NextConfig } from "next";

const headers = [
  { key: "x-content-type-options", value: "nosniff" },
  { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
  { key: "x-frame-options", value: "DENY" },
  { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://api.razorpay.com\")" },
  { key: "cross-origin-opener-policy", value: "same-origin-allow-popups" },
  ...(process.env.APP_URL?.startsWith("https://") ? [{ key: "strict-transport-security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
];
const config: NextConfig = {
  // The test site is built beside the real one, not over it. See tests/support/site.mjs.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR, typescript: { tsconfigPath: "tsconfig.site.json" } } : {}),
  poweredByHeader: false,
  reactStrictMode: true,
  agentRules: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: import.meta.dirname, rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
  // The PDF writer opens these by path, which the bundler can't see.
  outputFileTracingIncludes: { "/api/**": ["./node_modules/@expo-google-fonts/source-sans-3/{400Regular,600SemiBold,700Bold}/*.ttf"] },
  headers: async () => [{ source: "/:path*", headers }],
};
export default config;
