import { webgpu_gl } from "@aeronautic/core/react";
import type { WebGPURenderer } from "three/webgpu";

/**
 * The renderer's factory, for R3F: WebGPU, or three's WebGL 2 fallback where
 * there is none. `?renderer=webgl` asks for the fallback, to check it.
 */
export const createRenderer = (
  antialias: boolean,
): ((props: object) => Promise<WebGPURenderer>) =>
  webgpu_gl({
    antialias,
    powerPreference: "high-performance",
    forceWebGL:
      new URLSearchParams(location.search).get("renderer") === "webgl",
  });
