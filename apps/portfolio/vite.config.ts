import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { analytics } from "./vite/analytics.ts";
import { articles } from "./vite/articles.ts";
import { assets } from "./vite/assets.ts";
import { jetDrawing } from "./vite/jetDrawing.ts";
import { policy } from "./vite/policy.ts";
import { preloadedFonts } from "./vite/fonts.ts";
import { libraryFixes } from "./vite/libraryFixes.ts";
import { hangarPreloads } from "./vite/hangarPreloads.ts";
import { prerenderedDocument } from "./vite/prerender.ts";

/**
 * Chunks of their own for what an update of the site leaves as it was, so that
 * who comes back has them. WebGL's part of three is for who has no WebGPU.
 */
const LIBRARIES = [
  { name: "three", test: /\/three\/src\/(?!renderers\/webgl-fallback)/ },
  {
    name: "react",
    test: /\/node_modules\/(?:react|react-dom|scheduler|zustand|use-sync-external-store)\//,
  },
  // Apart from react, as the page of the account draws nothing with three
  { name: "fiber", test: /\/node_modules\/(?:its-fine|@react-three)\// },
];

/** React Three Fiber and earthkit name WebGLRenderer, which three/webgpu does not have. */
const WITHOUT_WEBGL_RENDERER = { shimMissingExports: true };

export default defineConfig({
  plugins: [
    react(),
    analytics(),
    assets(),
    articles(),
    preloadedFonts(),
    hangarPreloads(),
    jetDrawing(),
    policy(),
    libraryFixes(),
    prerenderedDocument(),
  ],
  resolve: {
    alias: [
      {
        find: "@",
        replacement: fileURLToPath(new URL("src", import.meta.url)),
      },
      // One three, and the one without WebGLRenderer, whoever imports it. File
      // by file, so that what nothing uses is left out
      { find: /^three(\/webgpu)?$/, replacement: "three/src/Three.WebGPU.js" },
      { find: /^three\/tsl$/, replacement: "three/src/Three.TSL.js" },
    ],
    dedupe: ["three", "react", "react-dom", "@react-three/fiber"],
  },
  optimizeDeps: { rolldownOptions: WITHOUT_WEBGL_RENDERER },
  build: {
    target: "es2022",
    // The renderer alone is past the default limit, and loads after the text is on screen
    chunkSizeWarningLimit: 1800,
    rolldownOptions: {
      ...WITHOUT_WEBGL_RENDERER,
      input: [
        "index.html",
        "dogfight/index.html",
        "account/index.html",
        "privacy/index.html",
      ],
      checks: { importIsUndefined: false },
      output: { codeSplitting: { groups: LIBRARIES } },
    },
  },
});
