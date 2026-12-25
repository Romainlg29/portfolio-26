import type { Painter } from "@/consoles";
import { type Area, inPicture, useSensors } from "../../sensors";

type Place = readonly [number, number, number];

/** The infrared's own place, and the hangar round it, metres. */
const EYE: Place = [0, 0.75, -6.7];
const ROOM = { left: -18.4, right: 23.6, wall: -31, floor: -2.4, roof: 9 };
const DESK = { x: -5.4, z: -17.6 } as const;
const POST_METERS = 3;

const COLD = "#101214";
const COOL = "#1b1e20";
const LINE = "#2c3033";
const WARM = "#8d9298";
const HOT = "#d7dadd";
const RADIANS = 180 / Math.PI;

const directionTo = ([x, y, z]: Place) => {
  const across = x - EYE[0];
  const ahead = EYE[2] - z;

  return {
    bearingDegrees: Math.atan2(across, ahead) * RADIANS,
    elevationDegrees:
      Math.atan2(y - EYE[1], Math.hypot(across, ahead)) * RADIANS,
  };
};

/** Fills a shape of the hangar, but for one that is part behind the camera. */
const fillShape = (
  { context }: Painter,
  area: Area,
  corners: readonly Place[],
  color: string,
): void => {
  const { gaze } = useSensors.getState();
  const points = corners.map((corner) =>
    inPicture(directionTo(corner), gaze, area),
  );

  context.beginPath();
  for (const point of points) {
    if (!point) return;

    context.lineTo(point.x, point.y);
  }
  context.closePath();
  context.fillStyle = color;
  context.fill();
};

/** An upright flat piece, square to the jet. */
const upright = (
  [left, right]: readonly [number, number],
  [bottom, top]: readonly [number, number],
  z: number,
): readonly Place[] => [
  [left, bottom, z],
  [right, bottom, z],
  [right, top, z],
  [left, top, z],
];

/**
 * The hangar's far wall, its posts and what is warm before it, drawn: for a
 * device that is not asked to draw the true one.
 */
export const paintDrawnHangar = (painter: Painter, area: Area): void => {
  const { left, right, wall, floor, roof } = ROOM;
  const { x, z } = DESK;

  painter.context.fillStyle = COLD;
  painter.context.fillRect(area.x, area.y, area.width, area.height);
  fillShape(painter, area, upright([left, right], [floor, roof], wall), COOL);
  for (let post = left; post < right; post += POST_METERS) {
    const sides = [post, post + 0.35] as const;

    fillShape(painter, area, upright(sides, [floor, roof], wall), LINE);
  }
  fillShape(painter, area, upright([x - 0.9, x - 0.8], [floor, -1.7], z), WARM);
  fillShape(painter, area, upright([x + 0.8, x + 0.9], [floor, -1.7], z), WARM);
  fillShape(painter, area, upright([x - 0.9, x + 0.9], [-1.75, -1.6], z), WARM);
  fillShape(painter, area, upright([x - 0.55, x - 0.05], [-1.5, -1.1], z), HOT);
  fillShape(painter, area, upright([x + 0.05, x + 0.55], [-1.5, -1.1], z), HOT);
  fillShape(painter, area, upright([-5.6, -4.5], [2.45, 2.6], -16.4), HOT);
};
