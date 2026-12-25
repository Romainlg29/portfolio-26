import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection } from "@/hangar";
import { warmUp } from "@/loading";
import { compilePasses } from "./rehearse";

/**
 * Gets ready all that the first picture did not show: the pipelines of what is
 * out of sight, or hidden until something opens on it.
 */
export const WarmUp: FC = () => {
  const get = useThree((state) => state.get);
  const reflection = useFloorReflection();

  useEffect(() => {
    void warmUp(() => {
      const { scene, camera } = get();
      const renderer = get().renderer as WebGPURenderer;
      const passes = [
        { scene, camera, target: null },
        reflection.passOf(scene),
      ];

      return compilePasses(renderer, passes, {
        isAll: true,
      });
    });
  }, [get, reflection]);

  return null;
};
