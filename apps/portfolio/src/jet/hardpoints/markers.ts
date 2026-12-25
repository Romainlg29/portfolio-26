import { isAft, type JetSide } from "@/camera/jetSide";
import { hardpoints } from "./hardpoints";
import type { LabelId } from "./useLabels";

/**
 * What is marked from a side of the jet: each hardpoint under the bay, the bay
 * as one and the wings from the front, and nothing from behind.
 */
export const markedAt = (side: JetSide): readonly LabelId[] => {
  if (isAft(side)) return [];
  if (side === "bay") return hardpoints.map(({ id }) => id);

  const wings = hardpoints.filter(({ place }) => place === "wing");

  return ["bay", ...wings.map(({ id }) => id)];
};
