import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { articles } from "./vite/articles.ts";
import { assets } from "./vite/assets.ts";
import { preloadedFonts } from "./vite/fonts.ts";
import { hangarPreloads } from "./vite/hangarPreloads.ts";
import { prerenderedDocument } from "./vite/prerender.ts";

export default defineConfig({
  plugins: [
    react(),
    assets(),
    articles(),
    preloadedFonts(),
    hangarPreloads(),
    prerenderedDocument(),
  ],
  resolve: {
    alias: [
      {
        find: "@",
        replacement: fileURLToPath(new URL("src", import.meta.url)),
      },
      // One three, and the one without WebGLRenderer, whoever imports it
      { find: /^three$/, replacement: "three/webgpu" },
    ],
    dedupe: ["three", "react", "react-dom", "@react-three/fiber"],
  },
  build: {
    target: "es2022",
    // The renderer alone is past the default limit, and loads after the text is on screen
    chunkSizeWarningLimit: 1800,
    // React Three Fiber names WebGLRenderer, which three/webgpu does not have
    rolldownOptions: {
      input: ["index.html", "dogfight/index.html"],
      checks: { importIsUndefined: false },
    },
  },
});
