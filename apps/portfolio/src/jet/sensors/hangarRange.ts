import type { Gaze } from "./scope";

type Place = readonly [number, number, number];

/** The infrared's own place on the nose, in the jet's frame, metres. */
export const INFRARED_EYE: Place = [0, 0.75, -6.7];
/** The hangar round it. */
export const ROOM = {
  left: -18.4,
  right: 23.6,
  wall: -31,
  back: 22,
  floor: -2.4,
  roof: 9,
} as const;

type Block = { from: Place; to: Place };

const WALLS: Block = {
  from: [ROOM.left, ROOM.floor, ROOM.wall],
  to: [ROOM.right, ROOM.roof, ROOM.back],
};
/** The desk with its screens, by its outside. */
const DESK: Block = {
  from: [-6.3, ROOM.floor, -18],
  to: [-4.5, -1.1, -17.2],
};
const RADIANS = Math.PI / 180;
/** Straight along an axis, a line never meets the sides beside it. */
const LEAST_SLOPE = 1e-9;

/** How far along a line it comes into a block, and out of it. */
const crossing = (
  way: Place,
  { from, to }: Block,
): readonly [number, number] => {
  let enters = -Infinity;
  let leaves = Infinity;

  for (const axis of [0, 1, 2] as const) {
    const slope = Math.abs(way[axis]) < LEAST_SLOPE ? LEAST_SLOPE : way[axis];
    const first = (from[axis] - INFRARED_EYE[axis]) / slope;
    const second = (to[axis] - INFRARED_EYE[axis]) / slope;

    enters = Math.max(enters, Math.min(first, second));
    leaves = Math.min(leaves, Math.max(first, second));
  }

  return [enters, leaves];
};

/** Which way something in the hangar is, from the infrared's own place. */
export const directionTo = ([x, y, z]: Place): Pick<
  Gaze,
  "bearingDegrees" | "elevationDegrees"
> => {
  const across = x - INFRARED_EYE[0];
  const ahead = INFRARED_EYE[2] - z;
  const up = y - INFRARED_EYE[1];

  return {
    bearingDegrees: Math.atan2(across, ahead) / RADIANS,
    elevationDegrees: Math.atan2(up, Math.hypot(across, ahead)) / RADIANS,
  };
};

/** What a laser along the infrared's gaze measures: the desk, or a wall. */
export const hangarRangeMeters = ({
  bearingDegrees,
  elevationDegrees,
}: Pick<Gaze, "bearingDegrees" | "elevationDegrees">): number => {
  const flat = Math.cos(elevationDegrees * RADIANS);
  const way: Place = [
    Math.sin(bearingDegrees * RADIANS) * flat,
    Math.sin(elevationDegrees * RADIANS),
    -Math.cos(bearingDegrees * RADIANS) * flat,
  ];
  const [enters, leaves] = crossing(way, DESK);
  const [, wall] = crossing(way, WALLS);

  return enters > 0 && enters < leaves ? enters : wall;
};
