import { MathUtils, Vector3 } from "three";
import { columnEdge } from "./layout";
import type { Scope, Segment, Spot } from "./Scope";

const RUNG_STEP_DEGREES = 5;
/** Rungs farther from where the jet goes than this are not drawn. */
const LADDER_REACH_DEGREES = 14;
const RUNG_RADIANS = 0.07;
const HORIZON_RADIANS = 0.32;
/** Of a rung's half, what is left free in the middle. */
const RUNG_GAP = 0.42;
const HORIZON_GAP = 0.3;
const CLEAR_TOP_PIXELS = 104;
/** The room of a column of numbers: inwards from its edge, and over the middle. */
const COLUMN_PIXELS = 130;
const COLUMN_TOP_PIXELS = 20;

const UP = new Vector3(0, 1, 0);
const heading = new Vector3();
const aside = new Vector3();
const rung = new Vector3();
const direction = new Vector3();
const left: Spot = { x: 0, y: 0, isAhead: false };
const right: Spot = { x: 0, y: 0, isAhead: false };

/** Where the nose points and where the jet goes. */
type Course = { nose: Vector3; velocity: Vector3 };

/** Finds both ends of a line across the heading, so high over the horizon. */
const findRung = (
  scope: Scope,
  degrees: number,
  halfRadians: number,
): boolean => {
  const radians = MathUtils.degToRad(degrees);

  rung
    .copy(heading)
    .multiplyScalar(Math.cos(radians))
    .addScaledVector(UP, Math.sin(radians));
  scope.spotOf(direction.copy(rung).addScaledVector(aside, -halfRadians), left);
  scope.spotOf(direction.copy(rung).addScaledVector(aside, halfRadians), right);

  return (
    left.isAhead &&
    right.isAhead &&
    // The clock and the heading are up there
    Math.min(left.y, right.y) > CLEAR_TOP_PIXELS * scope.scale
  );
};

/** Whether a step would run through the numbers, as it does in a steep bank. */
const isOverColumns = (scope: Scope, x: number, y: number): boolean =>
  Math.abs(x - scope.middleX) >
    columnEdge(scope) - COLUMN_PIXELS * scope.scale &&
  y > scope.middleY - COLUMN_TOP_PIXELS * scope.scale;

/** Whether a step would cross one of the cockpit's screens. */
const isOverScreens = (scope: Scope): boolean =>
  scope.isCovered(left.x, left.y) ||
  scope.isCovered(right.x, right.y) ||
  scope.isCovered((left.x + right.x) / 2, (left.y + right.y) / 2);

/** One step of the ladder. Its ends point to the horizon. */
const paintRung = (scope: Scope, degrees: number): void => {
  if (!findRung(scope, degrees, RUNG_RADIANS)) return;

  const acrossX = right.x - left.x;
  const acrossY = right.y - left.y;

  if (isOverColumns(scope, left.x + acrossX / 2, left.y + acrossY / 2)) return;
  if (isOverScreens(scope)) return;

  const share = (1 - RUNG_GAP) / 2;
  const tick =
    (Math.sign(degrees) * 7 * scope.scale) / Math.hypot(acrossX, acrossY);
  const [tickX, tickY] = [-acrossY * tick, acrossX * tick];
  const innerLeft = [left.x + acrossX * share, left.y + acrossY * share];
  const innerRight = [right.x - acrossX * share, right.y - acrossY * share];

  if (degrees < 0) {
    scope.context.setLineDash([7 * scope.scale, 5 * scope.scale]);
  }
  scope.line([...innerLeft, left.x, left.y], "dim", 1.3);
  scope.line([...innerRight, right.x, right.y], "dim", 1.3);
  scope.context.setLineDash([]);
  scope.strokes(
    [
      [left.x, left.y, left.x + tickX, left.y + tickY],
      [right.x, right.y, right.x + tickX, right.y + tickY],
    ],
    "dim",
    1.3,
  );
  for (const [end, way] of [
    [left, -1],
    [right, 1],
  ] as const) {
    scope.text(
      String(Math.abs(degrees)),
      { x: end.x + acrossX * 0.12 * way, y: end.y + acrossY * 0.12 * way },
      { size: 11, ink: "dim", align: "center" },
    );
  }
};

/** Each half of the horizon, unless it would end over a screen. */
const paintHorizon = (scope: Scope): void => {
  if (!findRung(scope, 0, HORIZON_RADIANS)) return;

  const share = (1 - HORIZON_GAP) / 2;
  const [acrossX, acrossY] = [right.x - left.x, right.y - left.y];
  const halves: Segment[] = [];

  if (!scope.isCovered(left.x, left.y)) {
    halves.push([
      left.x,
      left.y,
      left.x + acrossX * share,
      left.y + acrossY * share,
    ]);
  }
  if (!scope.isCovered(right.x, right.y)) {
    halves.push([
      right.x - acrossX * share,
      right.y - acrossY * share,
      right.x,
      right.y,
    ]);
  }
  scope.strokes(halves);
};

/** Where the two numbers and their units are: see `paintWindow`. */
const numberPlaces = (scope: Scope) => {
  const { middleX, boxY, scale } = scope;
  const column = columnEdge(scope);
  const [width, height] = [76 * scale, 44 * scale];
  // The unit is under its number upright, and over it otherwise
  const top = boxY - (scope.isOverThumbs ? 14 : 30) * scale;

  return [
    [middleX - column + 70 * scale - width, top, width, height],
    [middleX + column - width, top, width, height],
  ] as const;
};

const degreesOver = ({ x, y, z }: Vector3): number =>
  MathUtils.radToDeg(Math.atan2(y, Math.hypot(x, z)));

/** The horizon, and the ladder round where the jet goes, as they really are. */
export const paintLadder = (scope: Scope, { nose, velocity }: Course): void => {
  heading.set(nose.x, 0, nose.z);
  // Straight up or down there is no heading
  if (heading.lengthSq() < 0.02) return;

  heading.normalize();
  aside.crossVectors(heading, UP);
  // The horizon breaks for the speed and the height, never runs through them
  scope.outside(numberPlaces(scope), () => paintHorizon(scope));
  // A phone has the horizon alone
  if (scope.isCompact) return;

  const path = degreesOver(velocity);
  const lowest = Math.ceil((path - LADDER_REACH_DEGREES) / RUNG_STEP_DEGREES);
  const highest = Math.floor((path + LADDER_REACH_DEGREES) / RUNG_STEP_DEGREES);

  for (let step = lowest; step <= highest; step += 1) {
    const degrees = step * RUNG_STEP_DEGREES;

    if (degrees === 0 || Math.abs(degrees) > 85) continue;

    const away = Math.abs(degrees - path) / LADDER_REACH_DEGREES;

    scope.faded(1 - away * away * 0.75, () => paintRung(scope, degrees));
  }
};
