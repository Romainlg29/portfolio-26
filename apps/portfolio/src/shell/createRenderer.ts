import { webgpu_gl } from "@aeronautic/core/react";
import type { WebGPURenderer } from "three/webgpu";
import { prepareRenderer } from "@/scene/prepareRenderer";
import { shareBufferNames } from "@/scene/shareBufferNames";

/**
 * The renderer's factory, for R3F: WebGPU, or three's WebGL 2 fallback where
 * there is none. `?renderer=webgl` asks for the fallback, to check it.
 */
export const createRenderer = (
  antialias: boolean,
): ((props: object) => Promise<WebGPURenderer>) => {
  const create = webgpu_gl({
    antialias,
    powerPreference: "high-performance",
    forceWebGL:
      new URLSearchParams(location.search).get("renderer") === "webgl",
  });

  return async (props) => {
    const renderer = await create(props);

    shareBufferNames(renderer);
    // Whoever waits for it is told if it fails
    prepareRenderer(renderer).catch(() => {});

    return renderer;
  };
};
