import { Quaternion, Vector3 } from "three";
import type { Combat } from "../../combat/Combat";
import type { Demand } from "../../input/PilotInput";
import type { LessonRun } from "../LessonRun";
import type { Moment } from "../Moment";

/** Everything that whoever flies a lesson can see and do. */
export type Cockpit = {
  combat: Combat;
  run: LessonRun;
  moment: Moment;
  demand: Demand;
};

/** Flies on by a frame: it reads the cue, as a visitor does. */
export type Flier = (cockpit: Cockpit) => void;

const inverse = new Quaternion();
const local = new Vector3();
const clamp = (value: number): number => Math.min(Math.max(value, -1), 1);

/** Rolls until what is wanted is over the canopy, and pulls towards it. */
export const steerTo = (
  { combat, demand }: Cockpit,
  towards: Vector3,
  gain = 4,
): void => {
  local
    .copy(towards)
    .normalize()
    .applyQuaternion(inverse.copy(combat.own.attitude).invert());

  const aside = Math.atan2(local.x, local.y);
  const off = Math.acos(clamp(-local.z));

  if (off < 0.03) {
    demand.roll += clamp(local.x * 6);
    demand.pitch += clamp(local.y * gain * 2);

    return;
  }

  demand.roll += clamp(aside * 1.6 - combat.own.rates.y * 0.2);
  if (Math.abs(aside) < 0.6) demand.pitch += clamp(off * gain);
};

/** Turns the lift to a bank, in radians to the right. */
export const bankTo = ({ combat, demand }: Cockpit, bank: number): void => {
  const up = new Vector3(0, 1, 0).applyQuaternion(combat.own.attitude);
  const right = new Vector3(1, 0, 0).applyQuaternion(combat.own.attitude);
  const now = Math.atan2(-right.y, up.y);
  const off = Math.atan2(Math.sin(bank - now), Math.cos(bank - now));

  demand.roll += clamp(off * 1.6);
};
