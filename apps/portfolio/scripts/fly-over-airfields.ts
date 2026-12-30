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
  /** Lined up with the others' runways, a few kilometres off */
  airfieldCalvi: {
    position: [10_620, 260, -32_500],
    headingDegrees: 180,
    speed: 0,
    gear: 1,
    eye: [0, 7, 28],
    looks: [0, -70, 1500],
  },
  airfieldFigari: {
    position: [32_970, 170, 87_814],
    headingDegrees: 47,
    speed: 0,
    gear: 1,
    eye: [0, 7, 28],
    looks: [0, -70, 1500],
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
  /** The same at the speed of a landing, for what its tyres throw up */
  airfieldRolling: {
    position: [10_625, 5.45, 39_788],
    headingDegrees: 25,
    speed: 75,
    throttle: 0,
    gear: 1,
    foe: [0, 0, 60],
    eye: [-14, 2.5, 38],
  },
  /** Another one that slides on its left wing, its leg gone */
  airfieldLeaning: {
    position: [10_625, 4.98, 39_788],
    headingDegrees: 25,
    rollDegrees: -15.7,
    speed: 60,
    throttle: 0,
    gear: 1,
    broken: 0b010_010,
    foe: [0, 0, 60],
    eye: [-10, 3, 77],
    looks: [12, -3, -22],
  },
  /** And on its belly */
  airfieldBelly: {
    position: [10_625, 3.78, 39_788],
    headingDegrees: 25,
    speed: 60,
    throttle: 0,
    foe: [0, 0, 60],
    eye: [-13, 2.4, 42],
  },
  /**
   * Another jet before the parked airliners. The own one is behind the eye: it is
   * the model of its seat, which has no wheels
   */
  airfieldApron: {
    position: [10_750, 5.45, 38_949],
    headingDegrees: 25,
    speed: 0,
    throttle: 0,
    gear: 1,
    foe: [0, 0, -60],
    eye: [13, 1.5, -38],
    looks: [-45, -4, -160],
  },
  /** Down the runway, from its own seat */
  airfieldSeat: {
    position: [10_793, 5.45, 39_426],
    headingDegrees: 25,
    speed: 0,
    throttle: 0,
    gear: 1,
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
