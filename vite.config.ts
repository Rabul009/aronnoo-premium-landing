import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { ViteImageOptimizer } from "vite-plugin-image-optimizer";

const webCryptoShim = fileURLToPath(new URL("./src/lib/webcrypto-shim.ts", import.meta.url));
const clientChunkGroups = [
  {
    name: "react-core",
    test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
    priority: 30,
  },
  {
    name: "tanstack-core",
    test: /@tanstack/,
    priority: 20,
  },
  {
    name: "state-feedback",
    test: /node_modules[\\/](zustand|sonner|use-sync-external-store)[\\/]/,
    priority: 10,
  },
];

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // The SDK's fallback dynamic import is unnecessary in browsers with Web Crypto.
      crypto: webCryptoShim,
    },
  },
  server: {
    host: "127.0.0.1",
    port: 8083,
  },
  plugins: [
    {
      name: "insforge-browser-webcrypto",
      enforce: "pre",
      resolveId(source, importer) {
        if (
          (source === "crypto" || source === "node:crypto") &&
          importer?.includes("@insforge/sdk")
        ) {
          return webCryptoShim;
        }
      },
    },
    {
      name: "client-chunk-groups",
      configEnvironment(name) {
        if (name !== "client") return;
        return {
          build: {
            rolldownOptions: {
              output: {
                codeSplitting: { groups: clientChunkGroups },
              },
            },
          },
        };
      },
    },
    tailwindcss(),
    tanstackStart({
      server: { entry: "server" },
      importProtection: {
        behavior: "error",
        client: { files: ["**/server/**"], specifiers: ["server-only"] },
      },
    }),
    nitro({
      defaultPreset: "cloudflare-module",
      // Nitro's worker preset currently passes `inlineDynamicImports: false`
      // together with Rolldown code splitting, which emits a conflicting-option
      // warning. A single worker bundle avoids the conflict; client routes remain split.
      rolldownConfig: {
        checks: { pluginTimings: false },
        output: { inlineDynamicImports: true },
      },
    }),
    viteReact(),
    ViteImageOptimizer({
      png: { quality: 80 },
      jpeg: { quality: 80 },
      jpg: { quality: 80 },
      webp: { quality: 80 },
      avif: { quality: 80 },
    }),
  ],
  build: {
    rolldownOptions: { checks: { pluginTimings: false } },
    cssMinify: "lightningcss",
    minify: "terser",
    terserOptions: {
      compress: {
        pure_funcs: ["console.log", "console.info"],
        drop_debugger: true,
      },
    },
  },
});
