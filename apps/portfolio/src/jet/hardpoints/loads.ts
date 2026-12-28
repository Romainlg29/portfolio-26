import type { Vector3Tuple } from "three";
import { type StoreKind, storeOf, stores } from "./storeKinds";

/** A rack under a wing, of two or three of a kind. */
export type RackId =
  | "aam_long_range_2"
  | "aam_short_range_2"
  | "aam_short_range_3"
  | "gbu_small_2"
  | "gbu_small_3";

/** What one hardpoint can carry, as it is saved and as the server reads it. */
export type LoadId = StoreKind | RackId;

export type Load = {
  id: LoadId;
  /** What all of it is */
  kind: StoreKind;
  /** How many of it */
  count: number;
  name: string;
  /** On the cockpit's screen, where there is little room */
  shortName: string;
  /** Of all its stores, and of the rack */
  massKilograms: number;
};

/** What is left of a load in a fight, where a rack is emptied one by one. */
export type LoadLeft = { kind: StoreKind; count: number; left: number };

/** How many of a kind there are racks for, as `RACKS` in `loadout.rs`. */
const RACK_SIZES: Readonly<Partial<Record<StoreKind, readonly number[]>>> = {
  aam_long_range: [2],
  aam_short_range: [2, 3],
  gbu_small: [2, 3],
};

const RACK_KILOGRAMS: Readonly<Record<number, number>> = { 2: 40, 3: 60 };

/** The most that one rack holds. */
export const MOST_ON_A_RACK = 3;

/** The racks there are, by how many stores each holds. */
export const RACKS = [2, MOST_ON_A_RACK] as const;

const ALONE: readonly Vector3Tuple[] = [[0, 0, 0]];

/**
 * Where each store of a rack hangs from where a single one would, in metres:
 * the left, the right, then the one below. The last is let go first. The fight
 * launches from there too: `Load::station` in `loadout.rs`.
 */
const STATIONS: Readonly<Record<number, readonly Vector3Tuple[]>> = {
  2: [
    [-0.19, -0.085, 0],
    [0.19, -0.085, 0],
  ],
  3: [
    [-0.24, -0.085, 0],
    [0.24, -0.085, 0],
    [0, -0.17, 0],
  ],
};

export const stationsOf = (count: number): readonly Vector3Tuple[] =>
  STATIONS[count] ?? ALONE;

const rackOf = (kind: StoreKind, count: number): Load => {
  const { name, shortName, massKilograms } = storeOf(kind);

  return {
    id: `${kind}_${count}` as RackId,
    kind,
    count,
    name: `${count} ${name.toLowerCase()}s`,
    shortName: `${shortName}×${count}`,
    massKilograms: count * massKilograms + (RACK_KILOGRAMS[count] ?? 0),
  };
};

/** All that can hang: each store alone, then the racks of it. */
export const loads: readonly Load[] = stores.flatMap((store) => [
  { ...store, id: store.kind, count: 1 },
  ...(RACK_SIZES[store.kind] ?? []).map((count) => rackOf(store.kind, count)),
]);

const byId = new Map<unknown, Load>(loads.map((load) => [load.id, load]));

export const loadOf = (id: LoadId): Load => byId.get(id)!;

export const isLoadId = (value: unknown): value is LoadId => byId.has(value);

/** All that a view of a fight can say of a hardpoint: a rack also with `:1`. */
const leftByText = new Map<string, LoadLeft>(
  loads.flatMap(({ id, kind, count }) => [
    [id, { kind, count, left: count }] as const,
    ...(count > 1
      ? Array.from(
          { length: count },
          (_store, left) => [`${id}:${left}`, { kind, count, left }] as const,
        )
      : []),
  ]),
);

/**
 * What a view of a fight says hangs somewhere, or nothing if it is unknown.
 * @hot
 */
export const readLoad = (text: string): LoadLeft | undefined =>
  leftByText.get(text);

/**
 * How many of a kind are left of all that hangs in a fight.
 * @hot
 */
export const countLeft = (
  hung: Readonly<Record<string, string>>,
  kind: string,
): number => {
  let count = 0;

  for (const id in hung) {
    const load = readLoad(hung[id]!);

    if (load?.kind === kind) count += load.left;
  }

  return count;
};

/** What is left of each kind that hangs in a fight, also of one all let go. */
export const countEach = (
  hung: Readonly<Record<string, string>>,
): Map<string, number> => {
  const counts = new Map<string, number>();

  for (const text of Object.values(hung)) {
    // One this page does not know is shown by its own name
    const { kind, left } = readLoad(text) ?? { kind: text, left: 1 };

    counts.set(kind, (counts.get(kind) ?? 0) + left);
  }

  return counts;
};
