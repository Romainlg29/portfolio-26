import { sceneDepth } from "@aeronautic/core";
import { webgpuGl } from "@aeronautic/core/react";
import { FloatType } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { isHeadset } from "@/quality/isHeadset";
import { drawsByWebGL } from "../drawsByWebGL";
import { keepPipelines } from "@/scene/keepPipelines";
import { countBindings } from "./countBindings";
import { fitHeadset } from "./fitHeadset";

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

  const create = webgpuGl({
    antialias,
    powerPreference: "high-performance",
    reversedDepthBuffer: true,
    forceWebGL: drawsByWebGL(),
  });

  return async (props) => {
    const renderer = await create(props);

    // Tiles fade in and out, by a pipeline that none may need in between
    keepPipelines(renderer);
    countBindings(renderer);
    if (isHeadset()) fitHeadset(renderer);

    return renderer;
  };
};
