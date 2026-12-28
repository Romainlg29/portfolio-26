import { useHelmet } from "../hud/useHelmet";
import { useFlightReplay } from "./useFlightReplay";

/**
 * Whether the scene is to be shown as night vision has it. A replay has its own
 * choice of that, as nobody wears the helmet then.
 */
export const isNightShown = (): boolean => {
  const { flight, sight } = useFlightReplay.getState();

  return flight === null ? useHelmet.getState().isNightView : sight === "night";
};

/** Whether the scene is to be shown by its warmth. */
export const isThermalShown = (): boolean => {
  const { flight, sight } = useFlightReplay.getState();

  return flight === null
    ? useHelmet.getState().isThermalView
    : sight === "thermal";
};
