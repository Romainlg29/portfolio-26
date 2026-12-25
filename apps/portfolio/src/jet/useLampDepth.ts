import { useFloorReflection } from "@/hangar";
import { LampDepth } from "./LampDepth";

/** One for each reflection, whose count says when it is drawn again. */
const depths = new WeakMap<object, LampDepth>();

/** What hides the lamps and the flames: drawn once for both. */
export const useLampDepth = (): LampDepth => {
  const reflection = useFloorReflection();
  const depth = depths.get(reflection) ?? new LampDepth();

  depths.set(reflection, depth);

  return depth;
};
