import type { LightsHandle } from "@aeronautic/lights/react";
import { useThree } from "@react-three/fiber";
import { useEffect, useState } from "react";
import type { Object3D, PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { compilePasses, recordPasses } from "@/scene/rehearse";
import type { LampDepth } from "./LampDepth";
import type { LampView } from "./LampView";

/** Makes the pipelines of the lamps' depth, for all that the jet has on it. */
export const useReadyDepth = (depth: LampDepth, jet: Object3D | null): void => {
  const get = useThree((state) => state.get);

  useEffect(() => {
    if (!jet) return;

    const prepare = (): void => {
      const { gl, scene, camera } = get();
      const renderer = gl as unknown as WebGPURenderer;
      const passes = recordPasses(renderer, () =>
        depth.draw(renderer, scene, camera as PerspectiveCamera),
      );

      void compilePasses(renderer, passes, { isAll: true });
    };

    // Its stores come later, when they do
    jet.addEventListener("childadded", prepare);

    return () => jet.removeEventListener("childadded", prepare);
  }, [depth, jet, get]);
};

/**
 * Makes all that the lamps are drawn with, and again for another airframe:
 * aeronautic then makes its beams, and their materials, anew.
 * @returns Whether it is done: they are held out of sight till then
 */
export const useReadyLamps = (
  lights: LightsHandle | null,
  airframe: object | null,
  view: LampView,
  depth: LampDepth,
): boolean => {
  const get = useThree((state) => state.get);
  const [readyAirframe, setReadyAirframe] = useState<object | null>(null);

  useEffect(() => {
    if (!lights || !airframe) return;

    let isCurrent = true;
    const [glare] = [lights.glare.material].flat();
    const { scene } = get();
    const renderer = get().gl as unknown as WebGPURenderer;
    const camera = get().camera as PerspectiveCamera;
    const hiding = recordPasses(renderer, () =>
      depth.draw(renderer, scene, camera),
    );

    // Its quads face either way, and never both: once is enough
    if (glare) glare.forceSinglePass = true;

    const own = { scene: view.scene, camera, target: view.target };
    const overlay = { scene: view.overlay, camera, target: null };

    void compilePasses(renderer, [...hiding, own], { isAll: true })
      .then(() =>
        compilePasses(renderer, [overlay], { inScene: scene, isAll: true }),
      )
      .then(() => {
        // An older airframe may be done last, and must not undo the newer
        if (isCurrent) setReadyAirframe(airframe);
      });

    return () => {
      isCurrent = false;
    };
  }, [lights, airframe, view, depth, get]);

  return airframe !== null && readyAirframe === airframe;
};
