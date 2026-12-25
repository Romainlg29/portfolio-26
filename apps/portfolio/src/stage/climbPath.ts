import { CatmullRomCurve3, Vector3, type Vector3Tuple } from "three";
import type { Framing } from "@/camera/framing";
import { easeSoftly, mix } from "./curves";

/** Where a camera is, what it looks at and how: the nine numbers it flies by. */
export type CameraPose = Float64Array;
export const POSE_SIZE = 9;

const TARGET = 3;
const FOV = 6;

/** A camera's place on the way, and the point it looks at from there. */
type Step = { eye: Vector3Tuple; target: Vector3Tuple };

/** Over the jet's back, for who comes from behind it. */
const OVER_THE_BACK: Step = { eye: [-2.6, 2.7, 2], target: [-0.2, 0.9, -3.6] };
/** Beside the cockpit, high enough to see into it. */
const BESIDE: Step = { eye: [-2.3, 1.75, -6.1], target: [0, 0.75, -4.1] };
/** Over the sill, under the raised canopy. */
const OVER_SILL: Step = {
  eye: [-0.62, 1.55, -4.15],
  target: [0.12, 0.5, -4.9],
};

const point = new Vector3();

/** A framing as those nine numbers. */
export const poseOf = ({
  position,
  target,
  fov,
  motion,
}: Framing): CameraPose =>
  Float64Array.of(...position, ...target, fov, motion.right, motion.up);

/**
 * The way of the head from beside the jet into its seat: up beside the
 * cockpit, over its sill, and down into the seat, looking where it goes.
 */
export class ClimbPath {
  protected readonly _eyes: CatmullRomCurve3;
  protected readonly _targets: CatmullRomCurve3;
  protected readonly _outside: CameraPose;
  protected readonly _seat: CameraPose;

  /**
   * @param outside Where it starts, or ends, beside the jet
   * @param seat The seat's own view
   */
  constructor(outside: CameraPose, seat: CameraPose) {
    const isBehind = outside[2]! > 0;
    const steps = [...(isBehind ? [OVER_THE_BACK] : []), BESIDE, OVER_SILL];
    const along = (
      offset: number,
      points: readonly Vector3Tuple[],
    ): CatmullRomCurve3 =>
      new CatmullRomCurve3(
        [
          new Vector3().fromArray(outside, offset),
          ...points.map((point) => new Vector3(...point)),
          new Vector3().fromArray(seat, offset),
        ],
        false,
        "centripetal",
      );

    this._outside = outside;
    this._seat = seat;
    this._eyes = along(
      0,
      steps.map(({ eye }) => eye),
    );
    this._targets = along(
      TARGET,
      steps.map(({ target }) => target),
    );
  }

  /**
   * Writes where the camera is.
   * @param share Of the way in, 0 beside the jet and 1 in the seat
   * @hot
   */
  read(share: number, into: CameraPose): void {
    const at = easeSoftly(share);

    this._eyes.getPoint(at, point);
    point.toArray(into, 0);
    this._targets.getPoint(at, point);
    point.toArray(into, TARGET);
    for (let i = FOV; i < POSE_SIZE; i += 1) {
      into[i] = mix(this._outside[i]!, this._seat[i]!, at);
    }
  }
}
