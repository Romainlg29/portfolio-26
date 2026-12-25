import type { JetSide } from "@/camera/jetSide";

/** Round the jet, from its nose. */
const SIDES: readonly JetSide[] = ["front", "bay", "rear", "flames", "nozzles"];

/** Less than this is a press, or a hand that is not steady. */
const LEAST_PIXELS = 48;
/** How many times more across than up a drag must be, to be a turn. */
const LEAST_SLANT = 1.5;

/** The next side of the jet one way round it, or the other. */
export const sideAfter = (side: JetSide, step: 1 | -1): JetSide =>
  SIDES[(SIDES.indexOf(side) + step + SIDES.length) % SIDES.length]!;

/** Which way a drag turns round the jet: to the left brings on the next. */
export const turnOfDrag = (across: number, down: number): 1 | -1 | null => {
  if (Math.abs(across) < LEAST_PIXELS) return null;
  if (Math.abs(across) < Math.abs(down) * LEAST_SLANT) return null;

  return across < 0 ? 1 : -1;
};
