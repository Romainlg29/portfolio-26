import { carriedBy, type StoreKind, storeOf, useLoadout } from "../hardpoints";
import { isOn, say } from "./useCockpit";

/** What the jet has to let go of, each kind once, with how many. */
export const weaponsAboard = (): ReadonlyMap<StoreKind, number> => {
  const counts = new Map<StoreKind, number>();

  for (const { load } of carriedBy(useLoadout.getState().assignment)) {
    const { kind, count } = load;

    if (kind !== "fuel_tank") counts.set(kind, (counts.get(kind) ?? 0) + count);
  }

  return counts;
};

/** The first weapon there is to let go of. */
export const chosenWeapon = (): StoreKind | null =>
  weaponsAboard().keys().next().value ?? null;

/** Pulls the trigger, or presses release: a parked jet lets nothing go. */
export const pull = (what: string) => (): void => {
  const weapon = chosenWeapon();

  if (!isOn("master-arm")) say(`${what}: master arm is safe`);
  else if (weapon === null) say(`${what}: nothing to release`);
  else say(`${what}: ${storeOf(weapon).name} inhibited, weight on wheels`);
};
