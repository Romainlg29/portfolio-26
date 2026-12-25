import { create } from "zustand";

/** What the jet throws out to be missed by a missile. */
export type MeasureName = "chaff" | "flares";

export const ABOARD: Readonly<Record<MeasureName, number>> = {
  chaff: 60,
  flares: 48,
};
/** How many go out at once. */
const SALVO = 2;

/**
 * What the exercise has left of each. A parked jet throws nothing out: what is
 * counted here comes back.
 */
export const useMeasures = create<Record<MeasureName, number>>()(() => ({
  ...ABOARD,
}));

/** Throws out a salvo in the exercise. Returns how many went, none at last. */
export const dispense = (name: MeasureName): number => {
  const left = useMeasures.getState()[name];
  const count = Math.min(SALVO, left);

  if (count > 0) useMeasures.setState({ [name]: left - count });

  return count;
};

export const restock = (name: MeasureName): void =>
  useMeasures.setState({ [name]: ABOARD[name] });
