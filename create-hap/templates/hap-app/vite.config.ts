import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import hapDev from "@hiapphub/vite-plugin-hap-dev";

export default defineConfig({
  plugins: [react(), hapDev({ devtools: true, manifest: "./manifest.json" })],
  base: "./",
  build: {
    outDir: "dist",
    assetsInlineLimit: 10240,
    rollupOptions: {
      output: {
        entryFileNames: "index.js",
        assetFileNames: "[name][extname]",
      },
    },
  },
});
