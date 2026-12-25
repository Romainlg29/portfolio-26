import { Flight } from "@aeronautic/core";
import { create } from "zustand";
import { useJetSide } from "@/camera";
import { type ControlName, NEUTRAL } from "./checkSequence";

export type LightSwitch = "navigation" | "anticollision" | "landing";

type JetSettings = {
  isCanopyOpen: boolean;
  isBayOpen: boolean;
  lights: Readonly<Record<LightSwitch, boolean>>;
  isCheckingControls: boolean;
  toggleCanopy: () => void;
  /** Opens the bay and looks into it, or shuts it */
  toggleBay: () => void;
  /** Opens the bay if it is shut, and looks into it */
  showBay: () => void;
  toggleLight: (light: LightSwitch) => void;
  checkControls: (isChecking: boolean) => void;
};

/** Whether the bay opened because the visitor went under it, and by no hand. */
let isOpenForTheLook = false;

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
  toggleCanopy: () =>
    set(({ isCanopyOpen }) => ({ isCanopyOpen: !isCanopyOpen })),
  toggleBay: () => {
    // Whoever throws it has it from then on
    isOpenForTheLook = false;

    const isBayOpen = !get().isBayOpen;
    const { side, lookAt } = useJetSide.getState();

    set({ isBayOpen });
    if (isBayOpen) lookAt("bay");
    else if (side === "bay") lookAt("front");
  },
  showBay: () => {
    useJetSide.getState().lookAt("bay");
    // For who is under it already, and has shut it
    set({ isBayOpen: true });
  },
  toggleLight: (light) =>
    set(({ lights }) => ({ lights: { ...lights, [light]: !lights[light] } })),
  checkControls: (isCheckingControls) => set({ isCheckingControls }),
}));

/** Going under the jet opens its bay, and coming out shuts what that opened. */
useJetSide.subscribe(({ side }, before) => {
  if (side === before.side) return;

  const { isBayOpen } = useJetSettings.getState();

  if (side === "bay" && !isBayOpen) {
    isOpenForTheLook = true;
    useJetSettings.setState({ isBayOpen: true });
  } else if (before.side === "bay" && isOpenForTheLook) {
    isOpenForTheLook = false;
    useJetSettings.setState({ isBayOpen: false });
  }
});
