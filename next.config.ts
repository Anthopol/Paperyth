import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Classic dynamic rendering: almost every screen is per-user and authenticated.
  turbopack: {
    // kokoro-js bundles a Transformers.js that also ships Node-only backends; the browser never needs them.
    resolveAlias: {
      "onnxruntime-node": "./src/lib/empty-module.ts",
      sharp: { browser: "./src/lib/empty-module.ts" },
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: ["nodemailer"],
  webpack: (config, { isServer }) => {
    // Speech models run only in browser workers: keep their Node backends out of every bundle.
    config.resolve.alias = isServer
      ? { ...config.resolve.alias, "kokoro-js": false, "onnxruntime-node": false }
      : { ...config.resolve.alias, "onnxruntime-node": false, sharp: false };
    return config;
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
