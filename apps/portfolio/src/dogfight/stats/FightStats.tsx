import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { WebGPURenderer } from "three/webgpu";
import type { Dogfight } from "../combat/Dogfight";

/** Has the analytics listen, once there is a picture. */
export const FightStats: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;

  useEffect(() => {
    let isWanted = true;
    let stop: (() => void) | undefined;

    void import("./startStats").then(({ startStats }) => {
      if (isWanted) stop = startStats(dogfight, renderer);
    });

    return () => {
      isWanted = false;
      stop?.();
    };
  }, [dogfight, renderer]);

  return null;
};
