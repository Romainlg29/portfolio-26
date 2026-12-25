import { sceneDepth } from "@aeronautic/core";
import { webgpuGl } from "@aeronautic/core/react";
import { FloatType } from "three";
import type { WebGPURenderer } from "three/webgpu";

/**
 * The renderer's factory, for R3F. Its depth is kept the other way round, which
 * tells apart both the cockpit's switches and a jet that is 10 km away.
 */
export const createDogfightRenderer = (
  antialias: boolean,
): ((props: object) => Promise<WebGPURenderer>) => {
  // Three keeps such a depth as floats, and WebGL copies it to nothing else:
  // the flames would lack what they are behind, and not be drawn
  sceneDepth().value.type = FloatType;

  return webgpuGl({
    antialias,
    powerPreference: "high-performance",
    reversedDepthBuffer: true,
    forceWebGL:
      new URLSearchParams(location.search).get("renderer") === "webgl",
  });
};
