/** What can hang from the jet: `store_kind` in `stores.glb`. */
export type StoreKind =
  | "aam_long_range"
  | "aam_short_range"
  | "gbu_small"
  | "fuel_tank"
  | "cruise_missile";

export type Store = {
  kind: StoreKind;
  name: string;
  /** On the cockpit's screen, where there is little room */
  shortName: string;
  massKilograms: number;
};

export const stores: readonly Store[] = [
  {
    kind: "aam_long_range",
    name: "Long range missile",
    shortName: "LONG",
    massKilograms: 160,
  },
  {
    kind: "aam_short_range",
    name: "Short range missile",
    shortName: "SHORT",
    massKilograms: 90,
  },
  {
    kind: "gbu_small",
    name: "Small bomb",
    shortName: "BOMB",
    massKilograms: 130,
  },
  {
    kind: "fuel_tank",
    name: "Fuel tank",
    shortName: "TANK",
    massKilograms: 1100,
  },
  {
    kind: "cruise_missile",
    name: "Cruise missile",
    shortName: "CRUISE",
    massKilograms: 1000,
  },
];

/** What holds a store under a wing, and shows on a radar as much as it does. */
export const PYLON = "pylon";
export const PYLON_MASS_KILOGRAMS = 110;

const byKind = new Map(stores.map((store) => [store.kind, store]));

export const storeOf = (kind: StoreKind): Store => byKind.get(kind)!;

export const isStoreKind = (value: unknown): value is StoreKind =>
  byKind.has(value as StoreKind);
