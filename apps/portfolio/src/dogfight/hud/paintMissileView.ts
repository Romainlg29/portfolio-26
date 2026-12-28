import { Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import type { Watched } from "../combat/MissileWatch";
import type { View } from "../net/messages";
import { tapeY } from "./layout";
import { paintWarning } from "./paintFight";
import { speedOfSound } from "./paintFlight";
import { readSituation, type Target, targetOfMissile } from "./readSituation";
import type { Scope, Spot } from "./Scope";

const NAUTICAL_MILES = 1 / 1852;
/** Slower than this it does not come nearer. */
const LEAST_CLOSING = 20;
const MOST_SECONDS = 99;

const spot: Spot = { x: 0, y: 0, isAhead: false };
const towards = new Vector3();
const closing = new Vector3();

type MissileFigures = {
  /** From the missile to its target, or null while that has no range */
  meters: number | null;
  /** Until it is there, as they both fly */
  seconds: number | null;
};

/** How far the missile still has to go, as the visitor's sensors know it. */
const figuresOf = (
  { own }: Combat,
  { missile }: Watched,
  target: Target | null,
): MissileFigures => {
  if (!target || target.meters === null) return { meters: null, seconds: null };

  const { position, velocity } = missile.follower;

  towards.copy(target.towards).add(own.position).sub(position);

  const meters = towards.length();

  // Only of one that is seen now is it known how it flies
  if (!target.drift) return { meters, seconds: null };

  const speed =
    closing.subVectors(velocity, own.velocity).sub(target.drift).dot(towards) /
    (meters || 1);
  const seconds = meters / Math.max(speed, LEAST_CLOSING);

  return { meters, seconds: seconds > MOST_SECONDS ? null : seconds };
};

const stateOf = ({ missile, endedSeconds, hasHit }: Watched): string => {
  if (hasHit !== null) return hasHit ? "HIT" : "MISSED";
  if (endedSeconds !== null) return "ENDED";

  return missile.isGuided === true ? "TRACKING" : "NO TRACK";
};

/** Corners round what it flies at, as from the seat. */
const paintMark = (scope: Scope): void => {
  const size = 15 * scope.scale;
  const { x, y } = spot;

  for (const [across, down] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    scope.line([
      x + (across * size) / 2,
      y + down * size,
      x + across * size,
      y + down * size,
      x + across * size,
      y + (down * size) / 2,
    ]);
  }
};

type MissilePicture = {
  watched: Watched;
  /** Where the camera is, from the visitor's jet */
  eye: Vector3;
  isCalm: boolean;
  /** Whether the pilot still has their own display, with its warnings */
  isInset?: boolean;
};

/**
 * What is written over the picture from behind the visitor's missile: little,
 * but always what would kill the pilot meanwhile.
 */
export const paintMissileView = (
  scope: Scope,
  combat: Combat,
  view: View,
  { watched, eye, isCalm, isInset = false }: MissilePicture,
): void => {
  const { middleX, scale } = scope;
  const situation = readSituation(combat, view);
  const { warning } = situation;
  const { follower, target: id } = watched.missile;
  // A server that does not say whom it is for has but one other jet
  const target =
    id === null ? situation.target : targetOfMissile(combat, view, id);
  const { meters, seconds } = figuresOf(combat, watched, target);
  const mach = follower.velocity.length() / speedOfSound(follower.position.y);
  const top = tapeY(scope);
  const isOver = watched.endedSeconds !== null;
  const figures = [
    `M ${mach.toFixed(1)}`,
    ...(meters === null ? [] : [`${(meters * NAUTICAL_MILES).toFixed(1)} NM`]),
    ...(seconds === null ? [] : [`${Math.ceil(seconds)} S`]),
  ];

  scope.text(
    `MISSILE  ${stateOf(watched)}`,
    { x: middleX, y: top },
    { size: 15, align: "center" },
  );
  if (!isOver) {
    scope.text(
      figures.join("   "),
      { x: middleX, y: top + 22 * scale },
      { size: 13, align: "center" },
    );
  }
  if (!isOver && target && target.meters !== null) {
    scope.spotOf(towards.copy(target.towards).sub(eye), spot);
    if (scope.isOnPicture(spot, 24)) paintMark(scope);
  }
  if (warning && !isInset) {
    paintWarning(scope, warning, { isAside: true, isCalm });
  }
};
