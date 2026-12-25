import { webgpuGl } from "@aeronautic/core/react";
import type { WebGPURenderer } from "three/webgpu";

/**
 * The renderer's factory, for R3F. Its depth is kept the other way round, which
 * tells apart both the cockpit's switches and a jet that is 10 km away.
 */
export const createDogfightRenderer = (
  antialias: boolean,
): ((props: object) => Promise<WebGPURenderer>) =>
  webgpuGl({
    antialias,
    powerPreference: "high-performance",
    reversedDepthBuffer: true,
    forceWebGL:
      new URLSearchParams(location.search).get("renderer") === "webgl",
  });
