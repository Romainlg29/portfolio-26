import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection, useLighting } from "@/hangar";
import { warmUp, whenIdle } from "@/loading";
import { compilePasses } from "./rehearse";

/** Whether the visitor asked for no more than what they look at. */
const isSavingData = (): boolean =>
  (navigator as { connection?: { saveData?: boolean } }).connection
    ?.saveData === true;

/**
 * Gets ready all that the first picture did not show: the pipelines of what is
 * out of sight, or hidden until something opens on it, then the day's light.
 */
export const WarmUp: FC = () => {
  const get = useThree((state) => state.get);
  const reflection = useFloorReflection();
  const lighting = useLighting();

  useEffect(() => {
    void warmUp(() => {
      const { gl, scene, camera } = get();
      const passes = [
        { scene, camera, target: null },
        reflection.passOf(scene),
      ];

      return compilePasses(gl as unknown as WebGPURenderer, passes, {
        isAll: true,
      });
    });

    if (isSavingData()) return;

    void warmUp(() =>
      lighting.loadDaylight(async (texture) => {
        await whenIdle();
        get().gl.initTexture(texture);
      }),
    );
  }, [get, reflection, lighting]);

  return null;
};
