import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "dist",
    rollupOptions: {
      input: "index.html",
      output: {
        entryFileNames: "index.js",
        assetFileNames: (info) =>
          info.name?.endsWith(".css") ? "style.css" : "assets/[name]-[hash][extname]",
      },
    },
  },
});
