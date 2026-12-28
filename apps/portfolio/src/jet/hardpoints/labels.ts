import { type Assignment, carriedBy, describeAt } from "./assignment";
import { fittingAt, type HardpointId, hardpointOf } from "./hardpoints";
import { type Load, loadOf } from "./loads";
import type { LabelId } from "./useLabels";

/** What a marker is on. */
export const nameOfLabel = (id: LabelId): string =>
  id === "bay" ? "Weapon bay" : hardpointOf(id).name;

/** What hangs there. The bay is told as one, from where its places are hid. */
export const describeLabel = (assignment: Assignment, id: LabelId): string => {
  if (id !== "bay") return describeAt(assignment, id);

  const { length } = carriedBy(assignment, "bay");

  return length === 0 ? "Empty" : `${length} inside`;
};

/** What fits on a hardpoint, a row for each kind of store: alone, then racks. */
export const rowsAt = (id: HardpointId): readonly (readonly Load[])[] => {
  const rows = new Map<string, Load[]>();

  for (const load of fittingAt(id).map((fitting) => loadOf(fitting))) {
    rows.set(load.kind, [...(rows.get(load.kind) ?? []), load]);
  }

  return [...rows.values()];
};

export const massWords = ({ massKilograms }: Load): string =>
  `${massKilograms.toLocaleString("en")} kg`;

/** What a load is called in its row, where the first one names the kind. */
export const nameInRow = ({ name, count }: Load): string =>
  count === 1 ? name : `×${count}`;
