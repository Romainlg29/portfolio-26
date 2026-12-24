import { Flight } from "@aeronautic/core";
import { create } from "zustand";
import { useShallow } from "zustand/shallow";
import { useJetSide } from "@/camera";
import { type ControlName, NEUTRAL } from "./checkSequence";
import { type Assignment, carriedBy, useLoadout } from "./hardpoints";

export type LightSwitch = "navigation" | "anticollision" | "landing";

/** What the consoles show of the jet. */
export type JetState = {
  isCanopyOpen: boolean;
  isBayOpen: boolean;
  assignment: Assignment;
  arePylonsFitted: boolean;
};

type JetSettings = Pick<JetState, "isCanopyOpen" | "isBayOpen"> & {
  lights: Readonly<Record<LightSwitch, boolean>>;
  isCheckingControls: boolean;
  /** Whether each hardpoint's line and name are drawn over the jet */
  areHardpointsShown: boolean;
  toggleCanopy: () => void;
  /** Opens the bay and looks into it, or shuts it */
  toggleBay: () => void;
  /** Opens the bay if it is shut, and looks into it */
  showBay: () => void;
  /** Hangs a preset, opens the bay and goes where most of it can be seen */
  load: (presetId: string) => void;
  toggleHardpoints: () => void;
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
  lights: { navigation: false, anticollision: false, landing: false },
  isCheckingControls: false,
  areHardpointsShown: true,
  toggleCanopy: () =>
    set(({ isCanopyOpen }) => ({ isCanopyOpen: !isCanopyOpen })),
  toggleBay: () => {
    const isBayOpen = !get().isBayOpen;
    const { side, lookAt } = useJetSide.getState();

    set({ isBayOpen });
    if (isBayOpen) lookAt("bay");
    else if (side === "bay") lookAt("front");
  },
  showBay: () => {
    set({ isBayOpen: true });
    useJetSide.getState().lookAt("bay");
  },
  load: (presetId) => {
    useLoadout.getState().load(presetId);
    set({ isBayOpen: true });

    const { assignment } = useLoadout.getState();
    const isUnderWing = carriedBy(assignment, "wing").length > 0;

    useJetSide.getState().lookAt(isUnderWing ? "front" : "bay");
  },
  toggleHardpoints: () =>
    set(({ areHardpointsShown }) => ({
      areHardpointsShown: !areHardpointsShown,
    })),
  toggleLight: (light) =>
    set(({ lights }) => ({ lights: { ...lights, [light]: !lights[light] } })),
  checkControls: (isCheckingControls) => set({ isCheckingControls }),
}));

/** The state the consoles show, rendering only when it changes. */
export const useJetState = (): JetState => ({
  ...useJetSettings(
    useShallow(({ isCanopyOpen, isBayOpen }) => ({ isCanopyOpen, isBayOpen })),
  ),
  ...useLoadout(
    useShallow(({ assignment, arePylonsFitted }) => ({
      assignment,
      arePylonsFitted,
    })),
  ),
});
