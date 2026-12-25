import { useThree } from "@react-three/fiber";
import { useCallback } from "react";
import type { Object3D, PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection } from "@/hangar";
import { compilePasses, recordPasses } from "@/scene/rehearse";
import { useLampDepth } from "./useLampDepth";

/**
 * Makes all that will draw something which is to be put on the jet, for the
 * window, for the floor and for what hides the lamps: once that is done it is
 * shown without a pause.
 */
export const usePrepareOnJet = (): ((
  parts: readonly Object3D[],
) => Promise<void>) => {
  const get = useThree((state) => state.get);
  const reflection = useFloorReflection();
  const depth = useLampDepth();

  return useCallback(
    async (parts) => {
      const { scene } = get();
      const camera = get().camera as PerspectiveCamera;
      const renderer = get().gl as unknown as WebGPURenderer;
      const ofAll = [
        { scene, camera, target: null },
        reflection.passOf(scene),
        ...recordPasses(renderer, () => depth.draw(renderer, scene, camera)),
      ];
      const passes = ofAll.flatMap((pass) =>
        parts.map((part) => ({ ...pass, scene: part })),
      );

      await compilePasses(renderer, passes, { inScene: scene, isAll: true });
    },
    [get, reflection, depth],
  );
};
