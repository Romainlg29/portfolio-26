import type { SurfaceSide } from "@aeronautic/controls";
import type { FlightValues } from "@aeronautic/core";
import type { ENGINES } from "../combat/parts";

/** How far a nozzle swings, -1 to 1: up is positive, which raises the nose. */
type NozzlePitch = (values: Readonly<FlightValues>) => number;

type Nozzle = { side: SurfaceSide; pitch: NozzlePitch };

/**
 * What each nozzle does: both swing up to raise the nose, and apart to roll,
 * the one on the wing that goes down the higher. Aeronautic turns
 * them with the yaw by itself, and keeps all of it within the model's limits.
 */
export const NOZZLES: Readonly<Record<(typeof ENGINES)[number], Nozzle>> = {
  leftEngine: { side: "left", pitch: ({ pitch, roll }) => pitch - roll },
  rightEngine: { side: "right", pitch: ({ pitch, roll }) => pitch + roll },
};
