import { Box3, Matrix4, type Object3D, Vector3 } from "three";
import type { CockpitAim } from "@/jet/cockpit/CockpitAim";
import type { HandSide } from "./SeatGrips";

/** What there is to hold round the place that the model has for a hand. */
const HELD: Readonly<Record<HandSide, Box3>> = {
  // The throttle is a bar that lies across, and the stick stands
  left: new Box3(
    new Vector3(-0.055, -0.02, -0.025),
    new Vector3(0.08, 0.025, 0.025),
  ),
  right: new Box3(
    new Vector3(-0.035, -0.07, -0.035),
    new Vector3(0.03, 0.09, 0.035),
  ),
};

const place = new Vector3();
const inverse = new Matrix4();

const metersTo = (
  lever: Object3D | null,
  side: HandSide,
  palm: Vector3,
): number =>
  lever === null
    ? Infinity
    : HELD[side].distanceToPoint(
        place.copy(palm).applyMatrix4(inverse.copy(lever.matrixWorld).invert()),
      );

/**
 * How far a hand is from what there is to hold of a lever.
 * @param palm The middle of the hand, in the world
 * @hot
 */
export const metersToLever = (
  { grips }: CockpitAim,
  side: HandSide,
  palm: Vector3,
): number => metersTo(grips[side], side, palm);

/** The lever that a hand is by, named after the hand that flies with it. */
export type NearLever = { side: HandSide; meters: number };

/**
 * Finds the lever that is nearer to a hand: the stick is the right hand's, and
 * the throttle the left one's.
 * @param palm The middle of the hand, in the world
 * @hot
 */
export const findLever = (
  aim: CockpitAim,
  palm: Vector3,
  into: NearLever,
): void => {
  const left = metersToLever(aim, "left", palm);
  const right = metersToLever(aim, "right", palm);

  into.side = left < right ? "left" : "right";
  into.meters = Math.min(left, right);
};
