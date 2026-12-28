import { useJetSide } from "@/camera";
import {
  type HardpointId,
  hardpointOf,
  type LoadId,
  useLoadout,
} from "./hardpoints";
import { type LabelId, useLabels } from "./hardpoints/useLabels";
import { useJetSettings } from "./settings";

/** What a marker does: the bay is gone under, and a hardpoint gives a choice. */
export const pressLabel = (id: LabelId): void => {
  if (id === "bay") useJetSide.getState().lookAt("bay");
  else useLabels.getState().choose(id);
};

/** Hangs what was chosen, or nothing, and shuts the choice. */
export const hangAt = (id: HardpointId, load: LoadId | null): void => {
  const { isBayOpen, toggleBay } = useJetSettings.getState();

  useLoadout.getState().assign(id, load);
  // What is hung in the bay is seen: its doors open for it
  if (hardpointOf(id).place === "bay" && !isBayOpen) toggleBay();
  useLabels.getState().choose(null);
};
