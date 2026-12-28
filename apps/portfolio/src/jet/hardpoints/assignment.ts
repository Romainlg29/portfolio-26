import {
  fittingAt,
  type HardpointId,
  type HardpointPlace,
  hardpointOf,
  hardpoints,
} from "./hardpoints";
import { isLoadId, type Load, type LoadId, loadOf } from "./loads";
import { PYLON_MASS_KILOGRAMS } from "./storeKinds";

/** What hangs on each hardpoint. One that is not named is empty. */
export type Assignment = Readonly<Partial<Record<HardpointId, LoadId>>>;

export const EMPTY: Assignment = {};

/** The hardpoints that carry something, in their own order. */
export const carriedBy = (
  assignment: Assignment,
  place?: HardpointPlace,
): readonly { id: HardpointId; load: Load }[] =>
  hardpoints.flatMap((hardpoint) => {
    const load = assignment[hardpoint.id];

    return load === undefined || (place && hardpoint.place !== place)
      ? []
      : [{ id: hardpoint.id, load: loadOf(load) }];
  });

/** Hangs a load on a hardpoint, or takes off what is there. */
export const assign = (
  assignment: Assignment,
  id: HardpointId,
  load: LoadId | null,
): Assignment => {
  const { [id]: _before, ...others } = assignment;

  if (load === null) return others;
  if (!fittingAt(id).includes(load)) return assignment;

  return { ...others, [id]: load };
};

/** What comes after a load on a hardpoint, for one press to change it. */
export const nextAt = (
  assignment: Assignment,
  id: HardpointId,
): LoadId | null => {
  const fitting = fittingAt(id);
  const load = assignment[id];

  return fitting[load === undefined ? 0 : fitting.indexOf(load) + 1] ?? null;
};

export const isSameAssignment = (left: Assignment, right: Assignment) =>
  hardpoints.every(({ id }) => left[id] === right[id]);

/** Which hardpoints have a pylon: the wings' that carry, or all if fitted. */
export const pylonsOf = (
  assignment: Assignment,
  arePylonsFitted: boolean,
): readonly HardpointId[] =>
  hardpoints
    .filter(
      ({ id, place }) =>
        place === "wing" && (arePylonsFitted || assignment[id] !== undefined),
    )
    .map(({ id }) => id);

/** What the jet carries, and whether a radar would see it. */
export const summarize = (assignment: Assignment, arePylonsFitted: boolean) => {
  const carried = carriedBy(assignment);
  const pylons = pylonsOf(assignment, arePylonsFitted);
  const storesKilograms = carried.reduce(
    (sum, { load }) => sum + load.massKilograms,
    0,
  );

  return {
    /** Each one of a rack counted */
    storeCount: carried.reduce((sum, { load }) => sum + load.count, 0),
    massKilograms: storesKilograms + pylons.length * PYLON_MASS_KILOGRAMS,
    /** Nothing under its wings: all it carries is inside */
    isStealth: pylons.length === 0,
  };
};

/** Keeps of what was saved only what there is, and hangs only where it fits. */
export const readAssignment = (saved: unknown): Assignment => {
  if (typeof saved !== "object" || saved === null) return EMPTY;

  const entries = new Map<string, unknown>(Object.entries(saved));
  let assignment = EMPTY;

  for (const { id } of hardpoints) {
    const load = entries.get(id);

    if (isLoadId(load)) assignment = assign(assignment, id, load);
  }

  return assignment;
};

/** What is on a hardpoint, in a word or two. */
export const describeAt = (assignment: Assignment, id: HardpointId): string => {
  const load = assignment[id];

  if (load !== undefined) return loadOf(load).name;

  return hardpointOf(id).place === "bay" ? "Empty" : "Clean";
};
