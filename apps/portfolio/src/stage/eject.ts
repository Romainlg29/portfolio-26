import { useLook } from "@/camera/look";
import { navigate } from "@/router";
import { isCalm } from "@/scene/isCalm";
import { playCue } from "@/sound/cues";
import { ejection } from "./ejection";
import { beginAct, useAct } from "./useAct";

/** The canopy's frame, where its bolts are. */
const BOLTS = [0, 1.2, -4.2] as const;

/**
 * Leaves the cockpit by the seat's rocket: the canopy goes, then the pilot.
 * Who asked for less motion only finds the desk again.
 */
export const eject = (): void => {
  if (useAct.getState().act === "ejection") return;

  if (isCalm()) {
    beginAct("ejection");
    navigate("/");

    return;
  }

  // The head comes up from the handle: it is about to be thrown out
  useLook.getState().lookAhead();
  ejection.start();
  beginAct("ejection");
  playCue("canopyJettison", [...BOLTS]);
};
