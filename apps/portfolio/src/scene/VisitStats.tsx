import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { warmUp } from "@/loading";

/** Starts counting once the hangar is up, for the first picture not to wait. */
export const VisitStats: FC = () => {
  const get = useThree((state) => state.get);

  useEffect(() => {
    let isWanted = true;
    let stop = (): void => {
      isWanted = false;
    };

    void warmUp(async () => {
      const { startStats } = await import("@/stats");

      if (isWanted) stop = startStats(get().gl as unknown as WebGPURenderer);
    });

    return () => stop();
  }, [get]);

  return null;
};
