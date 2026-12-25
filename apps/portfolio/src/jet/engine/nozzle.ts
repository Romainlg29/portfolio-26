import { defaultControlMixing, nozzleOpening } from "@aeronautic/controls";

/** The model's exits, shut and open. */
const SHUT_METERS = 0.21;
const OPEN_METERS = 0.36;
const SCHEDULE = defaultControlMixing();

/**
 * This jet's nozzles in reheat: their radius, gas that leaves above the air's
 * pressure, for its diamonds, little soot and much of a flame's own blue.
 */
export const NOZZLE = {
  nozzleRadiusMeters: OPEN_METERS,
  pressureRatio: 1.5,
  sootPerMeter: 0.3,
  // Eddies that tear its edge, more of it the farther it has gone
  turbulence: 1.5,
  bandStrength: 0.13,
  bandColor: "#5a63ff",
};

/** How wide the petals leave an exit, by what drives them. */
export const exitMeters = (throttle: number): number =>
  SHUT_METERS + (OPEN_METERS - SHUT_METERS) * nozzleOpening(throttle, SCHEDULE);
