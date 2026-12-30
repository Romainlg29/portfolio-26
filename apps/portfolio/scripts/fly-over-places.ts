/** Where `fly-over.ts` can fly, and what is there with the jet. */
export type Place = {
  /** Metres east, over the sea, and south of the middle */
  position: [number, number, number];
  headingDegrees: number;
  pitchDegrees?: number;
  rollDegrees?: number;
  speed: number;
  loadFactor?: number;
  throttle?: number;
  /** Where another jet flies along, metres to the right, up and ahead */
  foe?: [number, number, number];
  /** What that one has under its wings, by where: see `OtherStores` */
  wingStores?: Record<string, string>;
  /** Looks from there at `foe`, or without one at the jet, not from its seat */
  eye?: [number, number, number];
  /** What `eye` looks at instead: metres to the jet's right, up and ahead */
  looks?: [number, number, number];
  /**
   * A missile that left it so many seconds before the picture is taken, or
   * several, one a second
   */
  missile?: {
    kind: "aam_long_range" | "aam_short_range";
    age: number;
    count?: number;
  };
  /** Looks at the first missile from there, metres to its right, up and ahead */
  beside?: [number, number, number];
  /** Flares let go so many seconds before it */
  flares?: number;
  /** How far its landing gear is out, from 0 to 1 */
  gear?: number;
  /** Whose gun fires, all the while */
  firing?: "own" | "foe";
  /** Whether the visitor's rounds strike `foe` */
  isStruck?: boolean;
  /**
   * What burns and leaks on `foe`, or without one on the jet itself: see `FIRES` and
   * `LEAKS`. It was hit there, in its own frame
   */
  burns?: {
    fires?: [number, number, number];
    leaks?: [number, number, number];
    hitAt?: [number, number, number];
  };
  /** `foe` is lost so many seconds before the picture */
  lost?: number;
};

/** Some of all that a jet can have there. */
const LOADED = {
  "left-wing-1": "aam_short_range_3",
  "right-wing-1": "aam_long_range_2",
  "left-wing-2": "aam_long_range",
  "right-wing-2": "fuel_tank",
};
/** As much of it as there can be. */
const FULL = {
  "left-wing-1": "aam_short_range_3",
  "right-wing-1": "aam_long_range_3",
  "left-wing-2": "aam_long_range_3",
  "right-wing-2": "aam_short_range_3",
};
const OPEN_SKY = {
  position: [400, 4500, 5500] as [number, number, number],
  headingDegrees: 0,
  speed: 260,
};

export const PLACES: Readonly<Record<string, Place>> = {
  start: { position: [400, 4500, 5500], headingDegrees: 0, speed: 260 },
  sea: { position: [-17_000, 18, 4000], headingDegrees: 75, speed: 270 },
  cloud: { position: [2000, 2550, 9000], headingDegrees: 20, speed: 230 },
  /** The sun is there to be looked at */
  sun: {
    position: [2000, 4500, 9000],
    headingDegrees: 36,
    pitchDegrees: 10,
    speed: 230,
  },
  /** Through a cloud, and out of it wet */
  wet: { position: [-3730, 2600, 0], headingDegrees: 36, speed: 200 },
  high: {
    position: [9000, 9500, 12_000],
    headingDegrees: 70,
    pitchDegrees: -14,
    speed: 280,
  },
  // Low passes, from behind the other jet and over the own one's tail
  skim: {
    position: [-17_000, 14, 4000],
    headingDegrees: 255,
    speed: 260,
    throttle: 1.1,
    foe: [32, -5, 150],
  },
  wake: {
    position: [-17_000, 7, 4000],
    headingDegrees: 255,
    speed: 260,
    throttle: 1.1,
    eye: [28, 16, 45],
  },
  // Cold enough for contrails, and as fast as sound
  trails: {
    position: [-9000, 11_000, 12_000],
    headingDegrees: 70,
    speed: 280,
    foe: [120, 40, 420],
  },
  cone: {
    position: [-17_000, 300, 4000],
    headingDegrees: 255,
    speed: 338,
    throttle: 1.1,
    foe: [0, 0, 60],
    eye: [-26, 4, 40],
  },
  trailsAside: {
    position: [-9000, 11_000, 12_000],
    headingDegrees: 70,
    speed: 280,
    foe: [0, 0, 60],
    eye: [-150, 60, 120],
  },
  // Just off the jet, well ahead of it as it still burns, and burnt out
  launch: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_short_range", age: 1.8 },
  },
  boost: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_long_range", age: 3.6 },
  },
  smoke: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_long_range", age: 13 },
  },
  motorAside: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_short_range", age: 2 },
    beside: [16, 4, -4],
  },
  // As a replay has it that flies along with the missile
  chase: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_long_range", age: 2.5 },
    beside: [3.4, 2.6, -6],
  },
  chaseAside: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_long_range", age: 2.5 },
    beside: [9, 2, -9],
  },
  // So near that all of a missile is to be made out, burning and burnt out
  longClose: {
    ...OPEN_SKY,
    missile: { kind: "aam_long_range", age: 2.5 },
    beside: [3.2, 0.9, 1],
  },
  shortClose: {
    ...OPEN_SKY,
    missile: { kind: "aam_short_range", age: 2 },
    beside: [2.6, 0.8, 0.8],
  },
  longOut: {
    ...OPEN_SKY,
    missile: { kind: "aam_long_range", age: 11 },
    beside: [2.6, 1, -2.2],
  },
  shortOut: {
    ...OPEN_SKY,
    missile: { kind: "aam_short_range", age: 5 },
    beside: [2.2, 0.8, -1.8],
  },
  // Into its nozzle, and where its flame begins
  longNozzle: {
    ...OPEN_SKY,
    missile: { kind: "aam_long_range", age: 2.5 },
    beside: [1.1, 0.5, -2.6],
  },
  shortNozzle: {
    ...OPEN_SKY,
    missile: { kind: "aam_short_range", age: 2 },
    beside: [1, 0.4, -2.2],
  },
  // Another jet with loads under its wings, from below, beside and behind
  loadedBelow: {
    ...OPEN_SKY,
    foe: [0, 0, 60],
    wingStores: LOADED,
    eye: [-9, -5, 68],
  },
  loadedAside: {
    ...OPEN_SKY,
    foe: [0, 0, 60],
    wingStores: LOADED,
    eye: [9, -1.6, 66],
  },
  loadedPylon: {
    ...OPEN_SKY,
    foe: [0, 0, 60],
    wingStores: LOADED,
    eye: [-7, -1.4, 62],
    looks: [-3, -0.6, 58],
  },
  loadedRack: {
    ...OPEN_SKY,
    foe: [0, 0, 60],
    wingStores: LOADED,
    eye: [6.5, -1.2, 62],
    looks: [3, -0.7, 58],
  },
  loadedBehind: {
    ...OPEN_SKY,
    foe: [0, 0, 60],
    wingStores: LOADED,
    eye: [3, -2.5, 48],
  },
  // To be timed: all that there can be
  loadedFull: {
    ...OPEN_SKY,
    foe: [0, 0, 60],
    wingStores: FULL,
    eye: [-9, -5, 68],
  },
  smokeAside: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_short_range", age: 3 },
    beside: [420, 90, -380],
  },
  // From behind, for the flame to be a point and the trail to be long
  motorFar: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_long_range", age: 4 },
    beside: [900, 150, -2500],
  },
  longAside: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_long_range", age: 7 },
    beside: [500, 100, -700],
  },
  // The same as `smoke`, with nothing in the air
  smokeNone: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
  },
  salvo: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    missile: { kind: "aam_long_range", age: 7, count: 6 },
  },
  // A salvo of flares as it burns, and the smoke it leaves
  flares: {
    position: [400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    flares: 1.5,
    eye: [45, 12, -170],
    looks: [0, -25, -290],
  },
  // Seen from over its nose, as its flares go
  flaresSeat: {
    position: [400, 4500, -9000],
    headingDegrees: 0,
    speed: 260,
    flares: 2.5,
    eye: [0, 6, 14],
    looks: [0, -4, -60],
  },
  flaresOut: {
    position: [8400, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    flares: 5,
    eye: [150, 30, -800],
    looks: [0, -60, -1090],
  },
  flaresOld: {
    position: [-7600, 4500, 5500],
    headingDegrees: 0,
    speed: 260,
    flares: 11,
    eye: [220, 40, -2300],
    looks: [0, -60, -2650],
  },
  // The gun: from the seat, from beside, at another jet, and at the sea and the land
  gun: { ...OPEN_SKY, firing: "own" },
  gunAside: { ...OPEN_SKY, firing: "own", eye: [16, 3, 12], looks: [0, 0, 14] },
  gunHits: { ...OPEN_SKY, foe: [4, 6, 350], firing: "own", isStruck: true },
  gunHitsNear: {
    ...OPEN_SKY,
    foe: [4, 6, 350],
    firing: "own",
    isStruck: true,
    eye: [18, 12, 325],
  },
  gunnedAt: {
    ...OPEN_SKY,
    foe: [30, 20, -260],
    firing: "foe",
    eye: [-9, 5, 30],
  },
  // A jet that burns: beside it, behind it, from its own seat, and as it blows up
  burnsNear: {
    ...OPEN_SKY,
    foe: [0, 0, 60],
    burns: { fires: [0.8, 0, 0], hitAt: [-0.8, 0.6, 2.8] },
    eye: [-16, 9, 66],
  },
  burnsBelow: {
    ...OPEN_SKY,
    foe: [0, 0, 60],
    burns: { fires: [0, 0, 1], leaks: [1, 0, 0] },
    eye: [-12, -9, 68],
  },
  burnsBehind: {
    ...OPEN_SKY,
    foe: [10, 0, 220],
    burns: { fires: [0.3, 1, 0] },
  },
  burnsAside: {
    ...OPEN_SKY,
    foe: [0, 0, 60],
    burns: { fires: [1, 1, 0] },
    eye: [-160, 40, 0],
    looks: [0, 0, -40],
  },
  burnsOwn: {
    ...OPEN_SKY,
    burns: { fires: [1, 0, 0] },
    eye: [-9, 6, 12],
  },
  blast: { ...OPEN_SKY, foe: [0, 0, 160], lost: 0.35, eye: [-60, 20, 100] },
  blastLater: {
    ...OPEN_SKY,
    foe: [0, 0, 160],
    lost: 1.5,
    eye: [-90, 30, 60],
  },
  strafeSea: {
    position: [-17_000, 160, 4000],
    headingDegrees: 75,
    pitchDegrees: -12,
    speed: 5,
    firing: "own",
    eye: [40, 25, 660],
    looks: [0, 0, 760],
  },
  strafeLand: {
    position: [24_000, 2300, 0],
    headingDegrees: 60,
    pitchDegrees: -40,
    speed: 5,
    firing: "own",
  },
  mountains: { position: [24_000, 2300, 0], headingDegrees: 60, speed: 250 },
  ajaccio: { position: [4000, 900, 42_000], headingDegrees: 60, speed: 240 },
  bastia: { position: [66_000, 900, -40_000], headingDegrees: 330, speed: 240 },
  /** Low over their roofs */
  ajaccioLow: {
    position: [4300, 230, 40_600],
    headingDegrees: 38,
    pitchDegrees: -4,
    speed: 200,
    eye: [0, 30, -40],
    looks: [0, -60, 900],
  },
  bastiaLow: {
    position: [65_600, 260, -45_300],
    headingDegrees: 345,
    pitchDegrees: -4,
    speed: 200,
    eye: [0, 30, -40],
    looks: [0, -60, 900],
  },
  /** By the map's edge, where numbers are at their coarsest */
  edge: {
    position: [20_000, 14, 114_000],
    headingDegrees: 10,
    speed: 260,
    throttle: 1.1,
    foe: [32, -5, 150],
  },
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
  bonifacio: {
    position: [38_000, 700, 95_000],
    headingDegrees: 60,
    speed: 240,
  },
};
