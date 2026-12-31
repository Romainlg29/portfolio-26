import { ENGINES, wholenessOf } from "../combat/parts";
import type { ShownJet } from "../combat/ShownFight";

/** Under this an engine lights no reheat, as in `crates/combat/src/airframe.rs`. */
const REHEAT_WHOLENESS = 0.5;

/** What one engine makes of the lever. */
const throttleOf = (throttle: number, wholeness: number): number => {
  if (wholeness <= 0) return 0;

  return wholeness > REHEAT_WHOLENESS ? throttle : Math.min(throttle, 1);
};

/** @hot */
export const writeThrottles = (
  throttles: number[],
  { throttle, engines, airframe }: ShownJet,
): void => {
  for (let index = 0; index < ENGINES.length; index += 1) {
    throttles[index] =
      engines[index]! *
      throttleOf(throttle, wholenessOf(airframe, ENGINES[index]!));
  }
};
