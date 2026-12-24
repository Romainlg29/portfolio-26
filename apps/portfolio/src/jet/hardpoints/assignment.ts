import {
  fittingAt,
  type HardpointId,
  type HardpointPlace,
  hardpointOf,
  hardpoints,
} from "./hardpoints";
import {
  isStoreKind,
  PYLON_MASS_KILOGRAMS,
  type StoreKind,
  storeOf,
} from "./storeKinds";

/** What hangs on each hardpoint. One that is not named is empty. */
export type Assignment = Readonly<Partial<Record<HardpointId, StoreKind>>>;

export const EMPTY: Assignment = {};

/** The hardpoints that carry something, in their own order. */
export const carriedBy = (
  assignment: Assignment,
  place?: HardpointPlace,
): readonly { id: HardpointId; kind: StoreKind }[] =>
  hardpoints.flatMap((hardpoint) => {
    const kind = assignment[hardpoint.id];

    return kind === undefined || (place && hardpoint.place !== place)
      ? []
      : [{ id: hardpoint.id, kind }];
  });

/** Hangs a store on a hardpoint, or takes off what is there. */
export const assign = (
  assignment: Assignment,
  id: HardpointId,
  kind: StoreKind | null,
): Assignment => {
  const { [id]: _before, ...others } = assignment;

  if (kind === null) return others;
  if (!fittingAt(id).includes(kind)) return assignment;

  return { ...others, [id]: kind };
};

/** What comes after a store on a hardpoint, for one press to change it. */
export const nextAt = (
  assignment: Assignment,
  id: HardpointId,
): StoreKind | null => {
  const kinds = fittingAt(id);
  const kind = assignment[id];

  return kinds[kind === undefined ? 0 : kinds.indexOf(kind) + 1] ?? null;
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
    (sum, { kind }) => sum + storeOf(kind).massKilograms,
    0,
  );

  return {
    storeCount: carried.length,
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
    const kind = entries.get(id);

    if (isStoreKind(kind)) assignment = assign(assignment, id, kind);
  }

  return assignment;
};

/** What is on a hardpoint, in a word or two. */
export const describeAt = (assignment: Assignment, id: HardpointId): string => {
  const kind = assignment[id];

  if (kind !== undefined) return storeOf(kind).name;

  return hardpointOf(id).place === "bay" ? "Empty" : "Clean";
};
