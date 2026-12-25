import { webgpu_gl } from "@aeronautic/core/react";
import type { WebGPURenderer } from "three/webgpu";
import { shareBufferNames } from "@/scene/shareBufferNames";

/**
 * The renderer's factory, for R3F. Its depth is kept the other way round, which
 * tells apart both the cockpit's switches and a jet that is 10 km away.
 */
export const createDogfightRenderer = (
  antialias: boolean,
): ((props: object) => Promise<WebGPURenderer>) => {
  const create = webgpu_gl({
    antialias,
    powerPreference: "high-performance",
    reversedDepthBuffer: true,
    forceWebGL:
      new URLSearchParams(location.search).get("renderer") === "webgl",
  });

  return async (props) => {
    const renderer = await create(props);

    shareBufferNames(renderer);

    return renderer;
  };
};
