/** What the weapon bay can carry: `store_kind` in `stores.glb`. */
export type StoreKind = "aam_long_range" | "aam_short_range" | "gbu_small";

/** What hangs on the bay's six hardpoints, front to back, right to left. */
export type Loadout = {
  id: string;
  name: string;
  note: string;
  stores: readonly (StoreKind | null)[];
};

const far = "aam_long_range";
const near = "aam_short_range";
const bomb = "gbu_small";

export const loadouts: readonly Loadout[] = [
  { id: "empty", name: "Empty", note: "Nothing in the bay", stores: [] },
  {
    id: "air",
    name: "Air to air",
    note: "4 long range, 2 short range missiles",
    stores: [far, near, far, far, near, far],
  },
  {
    id: "strike",
    name: "Strike",
    note: "2 long range missiles, 4 small bombs",
    stores: [far, bomb, far, bomb, bomb, bomb],
  },
];

export const loadoutNamed = (id: string): Loadout =>
  loadouts.find((loadout) => loadout.id === id) ?? loadouts[0]!;

/** `HP_Bay_C_01` to `HP_Bay_C_06` */
export const hardpointName = (index: number): string =>
  `HP_Bay_C_0${index + 1}`;
