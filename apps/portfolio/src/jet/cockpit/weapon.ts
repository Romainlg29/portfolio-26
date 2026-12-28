import { carriedBy, type StoreKind, storeOf, useLoadout } from "../hardpoints";
import { useSensors } from "../sensors";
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

/** The weapon chosen, or the first there is once it is gone. */
export const chosenWeapon = (): StoreKind | null => {
  const { weapon } = useSensors.getState();
  const aboard = weaponsAboard();

  if (weapon !== null && aboard.has(weapon)) return weapon;

  return aboard.keys().next().value ?? null;
};

export const chooseNextWeapon = (): void => {
  const kinds = [...weaponsAboard().keys()];
  const chosen = chosenWeapon();

  if (chosen === null) {
    say("Weapon: none aboard");

    return;
  }

  const weapon = kinds[(kinds.indexOf(chosen) + 1) % kinds.length]!;

  useSensors.setState({ weapon });
  say(`Weapon: ${storeOf(weapon).name}`);
};

/** Pulls the trigger, or presses release: a parked jet lets nothing go. */
export const pull = (what: string) => (): void => {
  const weapon = chosenWeapon();

  if (!isOn("master-arm")) say(`${what}: master arm is safe`);
  else if (weapon === null) say(`${what}: nothing to release`);
  else say(`${what}: ${storeOf(weapon).name} inhibited, weight on wheels`);
};
