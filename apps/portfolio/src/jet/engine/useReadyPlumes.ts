import type { AfterburnerBatchHandle } from "@aeronautic/afterburner/react";
import { useThree } from "@react-three/fiber";
import { useEffect, useState } from "react";
import type { PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection } from "@/hangar";
import { warmUp } from "@/loading";
import { compilePasses, recordPasses } from "@/scene/rehearse";
import type { Fire } from "./useBurning";

/**
 * Makes all that the flames are drawn with, while nothing else is asked for.
 * @returns Whether it is done: an engine lit before burns unseen till then
 */
export const useReadyPlumes = (
  batch: AfterburnerBatchHandle | null,
  { view, depth, flames, air }: Fire,
): boolean => {
  const get = useThree((state) => state.get);
  const reflection = useFloorReflection();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!batch) return;

    let isWanted = true;

    void warmUp(async () => {
      const { scene } = get();
      const renderer = get().gl as unknown as WebGPURenderer;
      const camera = get().camera as PerspectiveCamera;
      const options = { inScene: scene, isAll: true };
      const reflected = reflection.passOf(scene);
      const hiding = recordPasses(renderer, () =>
        depth.draw(renderer, scene, camera),
      );

      await compilePasses(renderer, hiding, { isAll: true });
      await compilePasses(
        renderer,
        [{ scene: view.scene, camera, target: view.target }],
        { isAll: true },
      );
      await compilePasses(
        renderer,
        [
          { scene: view.overlay, camera, target: null },
          { scene: air.puffs.group, camera, target: null },
          { ...reflected, scene: flames.group },
        ],
        options,
      );
      if (!isWanted) return;

      setIsReady(true);
      get().invalidate();
    });

    return () => {
      isWanted = false;
    };
  }, [batch, view, depth, flames, air, reflection, get]);

  return isReady;
};
