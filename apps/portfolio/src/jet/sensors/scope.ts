/** A point of a screen, in its units, `y` down. */
export type Point = { x: number; y: number };
export type Area = Point & { width: number; height: number };

const RADIANS = Math.PI / 180;

type Polar = { bearingDegrees: number; rangeMeters: number };

/**
 * A B-scope: bearing across and range up, so a contact on a collision course
 * comes straight down it.
 * @returns Null for what is out of its reach
 */
export const onBearingScope = (
  { bearingDegrees, rangeMeters }: Polar,
  area: Area,
  { reachDegrees, scaleMeters }: { reachDegrees: number; scaleMeters: number },
): Point | null =>
  Math.abs(bearingDegrees) > reachDegrees || rangeMeters > scaleMeters
    ? null
    : {
        x: area.x + (area.width * (bearingDegrees / reachDegrees + 1)) / 2,
        y: area.y + area.height * (1 - rangeMeters / scaleMeters),
      };

/** A plan with the jet's nose up. What is out of it is still given. */
export const onPlan = (
  { bearingDegrees, rangeMeters }: Polar,
  center: Point,
  unitsPerMeter: number,
): Point => {
  const bearing = bearingDegrees * RADIANS;
  const reach = rangeMeters * unitsPerMeter;

  return {
    x: center.x + Math.sin(bearing) * reach,
    y: center.y - Math.cos(bearing) * reach,
  };
};

/** Where a camera on the nose looks, and how wide. */
export type Gaze = {
  /** To the right, and up */
  bearingDegrees: number;
  elevationDegrees: number;
  /** Across the picture */
  fieldDegrees: number;
};

type Direction = { bearingDegrees: number; elevationDegrees: number };

/**
 * Where a direction is in a camera's picture, as an eye or a lens has it.
 * @returns Null for what is behind it
 */
export const inPicture = (
  { bearingDegrees, elevationDegrees }: Direction,
  gaze: Gaze,
  area: Area,
): Point | null => {
  const across = (bearingDegrees - gaze.bearingDegrees) * RADIANS;
  const up = elevationDegrees * RADIANS;
  const tilt = gaze.elevationDegrees * RADIANS;
  const flat = Math.cos(up) * Math.cos(across);
  const depth = flat * Math.cos(tilt) + Math.sin(up) * Math.sin(tilt);

  if (depth <= 0.01) return null;

  const right = Math.cos(up) * Math.sin(across);
  const above = Math.sin(up) * Math.cos(tilt) - flat * Math.sin(tilt);
  const lens =
    area.width / 2 / Math.tan((gaze.fieldDegrees * RADIANS) / 2) / depth;

  return {
    x: area.x + area.width / 2 + right * lens,
    y: area.y + area.height / 2 - above * lens,
  };
};

export const isInside = ({ x, y }: Point, area: Area): boolean =>
  x >= area.x &&
  x <= area.x + area.width &&
  y >= area.y &&
  y <= area.y + area.height;

/** The nearest mark to a press, or null when none is within reach. */
export const pickNearest = <Mark extends { at: Point }>(
  marks: readonly Mark[],
  press: Point,
  reach: number,
): Mark | null => {
  let nearest: Mark | null = null;
  let least = reach;

  for (const mark of marks) {
    const away = Math.hypot(mark.at.x - press.x, mark.at.y - press.y);

    if (away <= least) {
      nearest = mark;
      least = away;
    }
  }

  return nearest;
};

/** From side to side and back: 0 to 1, then to 0, once a period. */
export const sweepShare = (seconds: number, periodSeconds: number): number => {
  const phase = (seconds / periodSeconds) % 1;

  return phase < 0.5 ? phase * 2 : 2 - phase * 2;
};
