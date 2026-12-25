import {
  INTERLOCKS,
  type InterlockName,
  isOnWheels,
  useWeightOnWheels,
  whyInhibited,
} from "../sensors";
import type { ControlId } from "./controlRow";
import { isOn, say, springOff, switchTo } from "./useCockpit";

/** The controls that the weight on the wheels takes the effect of. */
const HELD: ReadonlyMap<ControlId, readonly [InterlockName, string]> = new Map([
  ["radar", ["radar", "Radar"]],
  ["jammer", ["jammer", "Jammer"]],
  ["chaff", ["measures", "Chaff"]],
  ["flares", ["measures", "Flares"]],
  ["laser", ["laser", "Laser"]],
]);

/** How a control stands while it is held, or null for one that is not. */
export const heldState = (id: ControlId): string | null => {
  const held = HELD.get(id);

  return held && isOnWheels() ? INTERLOCKS[held[0]].spokenState : null;
};

/** Whether what a switch stands for works: it is on, and nothing holds it. */
export const isWorking = (id: ControlId): boolean =>
  isOn(id) && heldState(id) === null;

/**
 * Has a switch that is held fall back, and says why.
 * @returns Whether it is held
 */
export const refuseHeld = (id: ControlId): boolean => {
  const held = HELD.get(id);
  const reason = held ? whyInhibited(...held) : null;

  if (reason === null) return false;

  springOff(id);
  say(reason);

  return true;
};

/** Nothing that was left on comes back by itself at the next take-off. */
useWeightOnWheels.subscribe((now) => {
  if (!now.isOnWheels) return;

  for (const id of HELD.keys()) if (isOn(id)) switchTo(id, false);
});
