import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import type { CameraRig } from "@/camera/CameraRig";
import type { Framing } from "@/camera/framing";
import type { Staging } from "@/stage/Staging";
import { stay, useDeparture } from "./useDeparture";

const STILL = { right: 0, up: 0, forward: 0 };

/** Beside the tunnel, with the doors ahead. */
const BEFORE_THE_DOORS: Framing = {
  position: [8.8, -0.9, 7.5],
  target: [4.6, 0.5, 21.6],
  fov: 52,
  motion: STILL,
};
const THROUGH_THEM: Framing = {
  position: [6.8, 0.8, 21],
  target: [6.6, 1.6, 40],
  fov: 66,
  motion: STILL,
};

/** From the dark on: the doors have begun to move by then. */
const GOES_AFTER = 1100;
const BLINDS_AFTER = 2300;
const LEAVES_AFTER = 3000;

/** Takes the camera out through the doors, and the page with it. */
export const useWayOut = (rig: CameraRig, staging: Staging): void => {
  const phase = useDeparture((state) => state.phase);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    if (phase !== "opening") return;

    const after = (milliseconds: number, act: () => void) =>
      setTimeout(act, milliseconds);

    staging.leave();
    rig.flyTo(BEFORE_THE_DOORS, true);
    invalidate();

    const timers = [
      after(80, () => delete document.documentElement.dataset.cut),
      after(GOES_AFTER, () => {
        rig.flyTo(THROUGH_THEM);
        invalidate();
      }),
      after(
        BLINDS_AFTER,
        () => (document.documentElement.dataset.leaving = ""),
      ),
      after(LEAVES_AFTER, () => useDeparture.getState().arrive()),
    ];

    return () => {
      for (const timer of timers) clearTimeout(timer);
      delete document.documentElement.dataset.leaving;
    };
  }, [phase, rig, staging, invalidate]);

  useEffect(() => {
    const { dataset } = document.documentElement;

    if (phase === "dark") dataset.cut = "";
    if (phase === null) delete dataset.departing;
    else dataset.departing = "";
  }, [phase]);

  useEffect(() => {
    // The back button can bring this very page back, as it was left
    addEventListener("pagehide", stay);

    return () => removeEventListener("pagehide", stay);
  }, []);
};
