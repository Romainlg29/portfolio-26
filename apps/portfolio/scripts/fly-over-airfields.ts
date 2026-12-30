import type { Place } from "./fly-over-places.ts";

/** Places of the fly-over at an airfield, with the gear out or on its way. */
export const AIRFIELDS = {
  /** Down to Ajaccio's runway 02, from some way off and just before it */
  airfieldFinal: {
    position: [9572, 150, 42_056],
    headingDegrees: 25,
    pitchDegrees: 6,
    speed: 75,
    throttle: 0.3,
    gear: 1,
  },
  airfieldShort: {
    position: [10_456, 30, 40_150],
    headingDegrees: 25,
    speed: 0,
    throttle: 0.3,
    gear: 1,
    eye: [0, 7, 28],
    looks: [0, -18, 300],
  },
  /** The same from over it */
  airfieldAbove: {
    position: [10_300, 420, 40_800],
    headingDegrees: 25,
    pitchDegrees: -12,
    speed: 60,
    eye: [0, 6, 25],
    looks: [0, -60, 300],
  },
  /** Another jet, parked on it before the own one */
  airfieldParked: {
    position: [10_793, 5.45, 39_426],
    headingDegrees: 25,
    speed: 0,
    throttle: 0,
    gear: 1,
    foe: [0, 0, 60],
    eye: [-11, 0.4, 73],
  },
  gearFolding: {
    position: [9572, 350, 42_056],
    headingDegrees: 25,
    speed: 120,
    throttle: 0.5,
    gear: 0.5,
    foe: [0, 0, 60],
    eye: [-8, -6, 70],
  },
} as const satisfies Record<string, Place>;
