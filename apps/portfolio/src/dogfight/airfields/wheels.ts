import { Vector3 } from "three";
import type { GroundHeight } from "../combat/wreckOf";

/**
 * Where the wheels stand on the ground, how large they are, and how much farther
 * down they hang in flight: as in `crates/combat/src/wheels.rs`.
 */
export const WHEELS = [
  {
    part: "Nose_C",
    wheel: "CTRL_Gear_Nose_Wheel_C",
    foot: new Vector3(0, -2.426, -6.35),
    radiusMeters: 0.272,
    widthMeters: 0.35,
    hangsMeters: 0.05,
  },
  {
    part: "Main_L",
    wheel: "CTRL_Gear_Main_L_Wheel",
    foot: new Vector3(-1.44, -2.426, 2.55),
    radiusMeters: 0.41,
    widthMeters: 0.3,
    hangsMeters: 0.15,
  },
  {
    part: "Main_R",
    wheel: "CTRL_Gear_Main_R_Wheel",
    foot: new Vector3(1.44, -2.426, 2.55),
    radiusMeters: 0.41,
    widthMeters: 0.3,
    hangsMeters: 0.15,
  },
] as const;

export type Wheel = (typeof WHEELS)[number];

/** From here on the legs are locked, and carry. */
export const GEAR_LOCKED = 0.95;

/** Wheels as near to the ground as this turn with it. */
const TOUCHES_METERS = 0.03;

type Placed = {
  readonly position: Vector3;
  readonly attitude: Parameters<Vector3["applyQuaternion"]>[0];
};

const foot = new Vector3();

/**
 * How far over the ground a wheel would be, were it as far in as when the jet
 * stands.
 * @hot
 */
export const metersOver = (
  wheel: Wheel,
  { position, attitude }: Placed,
  groundHeight: GroundHeight,
): number => {
  foot.copy(wheel.foot).applyQuaternion(attitude).add(position);

  return foot.y - groundHeight(foot.x, foot.z);
};

/** @hot */
export const isTouching = (wheel: Wheel, meters: number): boolean =>
  meters < wheel.hangsMeters + TOUCHES_METERS;
