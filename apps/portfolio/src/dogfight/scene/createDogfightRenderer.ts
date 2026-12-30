import { sceneDepth } from "@aeronautic/core";
import { webgpuGl } from "@aeronautic/core/react";
import { FloatType } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { isHeadset } from "@/quality/isHeadset";
import { drawsByWebGL } from "../drawsByWebGL";
import { avoidTransients } from "@/scene/avoidTransients";
import { keepPipelines } from "@/scene/keepPipelines";
import { countBindings } from "./countBindings";
import { fitHeadset } from "./fitHeadset";

/**
 * The renderer's factory, for R3F. Its depth is kept the other way round, which
 * tells apart both the cockpit's switches and a jet that is 10 km away.
 *
 * On the page `CloudView` smooths the edges of all that is solid, in a picture of
 * its own. What the renderer draws over it is clouds, smoke and flames, whose edges
 * are soft: smoothed as well, they took a phone four times their picture's memory.
 * A headset has all of it drawn at once, and smoothed.
 * @param antialias Whether edges are smoothed at all
 */
export const createDogfightRenderer = (
  antialias: boolean,
): ((props: object) => Promise<WebGPURenderer>) => {
  // Three keeps such a depth as floats, and WebGL copies it to nothing else:
  // the flames would lack what they are behind, and not be drawn
  sceneDepth().value.type = FloatType;

  const create = webgpuGl({
    antialias: antialias && isHeadset(),
    powerPreference: "high-performance",
    reversedDepthBuffer: true,
    forceWebGL: drawsByWebGL(),
  });

  return async (props) => {
    avoidTransients();

    const renderer = await create(props);

    // Tiles fade in and out, by a pipeline that none may need in between
    keepPipelines(renderer);
    countBindings(renderer);
    if (isHeadset()) fitHeadset(renderer);

    return renderer;
  };
};
