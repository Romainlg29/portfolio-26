import type { usePower } from "./usePower";

/**
 * All that a screen shows of the power, as one value to compare: what runs up
 * goes by tenths, and not by frames.
 */
export const powerShown = (
  state: ReturnType<typeof usePower.getState>,
): string =>
  [
    state.battery,
    state.externalPower,
    state.auxiliaryPower,
    Math.floor(state.auxiliaryShare * 10),
    state.engineMaster,
    state.ignition,
    state.engineControl,
    state.fuelBoost,
    state.generatorSwitches.left,
    state.generatorSwitches.right,
    state.generatorShares.left === 1,
    state.generatorShares.right === 1,
    state.automatic?.id,
    state.checklist,
    state.message,
  ].join(" ");
