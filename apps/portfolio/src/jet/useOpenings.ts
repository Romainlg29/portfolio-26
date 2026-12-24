import type { ControlRig } from "@aeronautic/controls";
import { useAirframe } from "@aeronautic/controls/react";
import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect } from "react";
import { useFloorReflection } from "@/hangar";
import { useRoute } from "@/router";
import { bayOpening, openCockpit } from "./JetMaterial";
import { BAY_CLIP } from "./jetModels";
import { useJetSettings } from "./settings";
import { type Openings, showParts } from "./visibleParts";

/** Shares of its travel a second: hydraulic doors, 2.5 s */
const BAY_RATE = 0.4;

/** How far the bay's doors open before their paint is out of the light. */
const OUT_OF_LIGHT = 0.5;
/** How far the canopy rises before the strips light the whole cockpit. */
const CLEAR_OF_LIGHT_DEGREES = 25;

const bayShareOf = (rig: ControlRig): number =>
  rig.clips.get(BAY_CLIP)?.position ?? 0;

/** Of the light the raised canopy lets in, what is in already. */
const canopyShareOf = (rig: ControlRig): number =>
  Math.min(rig.value("CTRL_Canopy_C") / CLEAR_OF_LIGHT_DEGREES, 1);

/** What is open on the jet now, and not only asked to be. */
export const openingsOf = (
  rig: ControlRig,
  isInCockpit: boolean,
): Openings => ({
  isInCockpit,
  isCanopyOpen: rig.value("CTRL_Canopy_C") > 0,
  isBayOpen: bayShareOf(rig) > 0,
});

/** Shows the insides as soon as something opens on them, until it is shut. */
const useVisibleParts = (rig: ControlRig | null): void => {
  const isInCockpit = useRoute().station === "cockpit";
  const invalidate = useThree((state) => state.invalidate);
  const reflection = useFloorReflection();

  useLayoutEffect(() => {
    if (!rig) return;

    let shown = "";

    const update = () => {
      const openings = openingsOf(rig, isInCockpit);
      const key = `${openings.isCanopyOpen} ${openings.isBayOpen}`;

      if (key !== shown) showParts(rig.root, openings);
      shown = key;
      bayOpening.value = Math.min(bayShareOf(rig) / OUT_OF_LIGHT, 1);
      openCockpit(isInCockpit ? 0 : canopyShareOf(rig));
      reflection.touch();
      invalidate();
    };

    update();

    return rig.onMoved(update);
  }, [rig, isInCockpit, reflection, invalidate]);
};

/** Opens the canopy and the bay of the nearest airframe, as they are set. */
export const useOpenings = (): void => {
  const rig = useAirframe();
  const invalidate = useThree((state) => state.invalidate);
  const isCanopyOpen = useJetSettings((state) => state.isCanopyOpen);
  const isBayOpen = useJetSettings((state) => state.isBayOpen);

  useVisibleParts(rig);

  useEffect(() => {
    rig?.setGroup("canopy", isCanopyOpen ? 1 : 0);
    invalidate();
  }, [rig, isCanopyOpen, invalidate]);

  useEffect(() => {
    rig?.setClip(BAY_CLIP, isBayOpen ? 1 : 0, BAY_RATE);
    invalidate();
  }, [rig, isBayOpen, invalidate]);
};
