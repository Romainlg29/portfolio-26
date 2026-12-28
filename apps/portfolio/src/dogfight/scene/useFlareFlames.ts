import { useInstance } from "@aeronautic/core/react";
import { FlareFlames } from "./FlareFlames";

/**
 * The fire of a jet's flares, to be in the scene.
 * @param count How many may burn at once
 */
export const useFlareFlames = (count: number): FlareFlames =>
  useInstance(
    () => new FlareFlames(count),
    [count],
    (made) => made.free(),
  );
