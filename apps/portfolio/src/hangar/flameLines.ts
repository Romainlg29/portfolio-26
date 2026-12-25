import { Vector3 } from "three";
import { uniform } from "three/tsl";

/** Where the jet's exhausts end, and how high and far aside they are. */
export const FLAME = {
  exitMeters: 7.21,
  heightMeters: 0.05,
  asideMeters: 0.75,
} as const;

/** Each flame as a line of light behind its nozzle, which `shineEngines` sets. */
export const flameUniforms = {
  leftLight: uniform(new Vector3()),
  rightLight: uniform(new Vector3()),
  leftMeters: uniform(1),
  rightMeters: uniform(1),
} as const;
