import { Flight } from "@aeronautic/core";
import { create } from "zustand";
import { useShallow } from "zustand/shallow";
import { useJetSide } from "@/camera";
import { type ControlName, NEUTRAL } from "./checkSequence";

export type LightSwitch = "navigation" | "anticollision" | "landing";

/** What the consoles show of the jet. */
export type JetState = {
  isCanopyOpen: boolean;
  isBayOpen: boolean;
  /** A loadout's id */
  loadout: string;
};

type JetSettings = JetState & {
  lights: Readonly<Record<LightSwitch, boolean>>;
  isCheckingControls: boolean;
  toggleCanopy: () => void;
  /** Opens the bay and looks into it, or shuts it */
  toggleBay: () => void;
  /** Hangs a loadout, and opens the bay for it to be seen */
  load: (loadout: string) => void;
  toggleLight: (light: LightSwitch) => void;
  checkControls: (isChecking: boolean) => void;
};

/**
 * The jet's flight. It is parked, so this is only what its controls read:
 * where the stick is, and the gear, which its own weight keeps down.
 */
export const flight = new Flight({ gear: 1, throttle: 0, ...NEUTRAL });

/** Moves one control by hand, which ends the control check. */
export const moveControl = (name: ControlName, value: number): void => {
  useJetSettings.getState().checkControls(false);
  flight.set({ [name]: value });
};

/** How the jet is set up on the hangar's floor. */
export const useJetSettings = create<JetSettings>()((set, get) => ({
  isCanopyOpen: false,
  isBayOpen: false,
  loadout: "air",
  lights: { navigation: false, anticollision: false, landing: false },
  isCheckingControls: false,
  toggleCanopy: () =>
    set(({ isCanopyOpen }) => ({ isCanopyOpen: !isCanopyOpen })),
  toggleBay: () => {
    const isBayOpen = !get().isBayOpen;
    const { side, lookAt } = useJetSide.getState();

    set({ isBayOpen });
    if (isBayOpen) lookAt("bay");
    else if (side === "bay") lookAt("front");
  },
  load: (loadout) => {
    set({ loadout, isBayOpen: true });
    useJetSide.getState().lookAt("bay");
  },
  toggleLight: (light) =>
    set(({ lights }) => ({ lights: { ...lights, [light]: !lights[light] } })),
  checkControls: (isCheckingControls) => set({ isCheckingControls }),
}));

/** The state the consoles show, rendering only when it changes. */
export const useJetState = (): JetState =>
  useJetSettings(
    useShallow(({ isCanopyOpen, isBayOpen, loadout }) => ({
      isCanopyOpen,
      isBayOpen,
      loadout,
    })),
  );
