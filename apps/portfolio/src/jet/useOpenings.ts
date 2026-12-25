import type { ControlRig } from "@aeronautic/controls";
import { useAirframe } from "@aeronautic/controls/react";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import { useFloorReflection } from "@/hangar";
import { canopy } from "@/stage/Canopy";
import { ejection } from "@/stage/ejection";
import { usePlace } from "@/stage/useAct";
import { bayOpening, openCockpit } from "./JetMaterial";
import { BAY_CLIP } from "./jetModels";
import { useJetSettings } from "./settings";
import { type Openings, showParts } from "./visibleParts";

/** Shares of its travel a second: hydraulic doors, 2.5 s */
const BAY_RATE = 0.4;
const CANOPY = "CTRL_Canopy_C";
/** What holds the canopy, and is still until its bolts go. */
const CANOPY_HINGE = "HINGE_Canopy_C";

/**
 * How far the bay's doors open before their paint is out of the light: 25
 * degrees. They hang from half of the clip on, and any left shines on them.
 */
const OUT_OF_LIGHT = 0.2;
/** How far the canopy rises before the strips light the whole cockpit. */
const CLEAR_OF_LIGHT_DEGREES = 25;

const bayShareOf = (rig: ControlRig): number =>
  rig.clips.get(BAY_CLIP)?.position ?? 0;

/** Of the light the raised canopy lets in, what is in already. */
const canopyShareOf = (rig: ControlRig): number =>
  Math.min(rig.value(CANOPY) / CLEAR_OF_LIGHT_DEGREES, 1);

/** What is open on the jet now, and not only asked to be. */
export const openingsOf = (
  rig: ControlRig,
  isInCockpit: boolean,
): Openings => ({
  isInCockpit,
  isCanopyOpen: rig.value(CANOPY) > 0,
  isBayOpen: bayShareOf(rig) > 0,
});

/** Shows the insides as soon as something opens on them, until it is shut. */
const useVisibleParts = (rig: ControlRig | null): void => {
  const isInCockpit = usePlace() === "cockpit";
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

/**
 * Puts the canopy of a model where the one canopy is. The rig itself moves
 * what it has no rate for in one frame, so the time it takes is not its own.
 */
const useCanopy = (rig: ControlRig | null): void => {
  const reflection = useFloorReflection();
  const hinge = useMemo(() => {
    const node = rig?.root.getObjectByName(CANOPY_HINGE);

    return node ? { node, rest: node.position.clone() } : null;
  }, [rig]);

  useFrame(() => {
    if (rig && rig.value(CANOPY) !== canopy.degrees) {
      rig.set(CANOPY, canopy.degrees);
    }
    if (!hinge) return;

    const { node, rest } = hinge;
    const { up, back, tumbleRadians } = ejection.fling;

    if (node.rotation.x === tumbleRadians) return;

    node.position.set(rest.x, rest.y + up, rest.z + back);
    node.rotation.x = tumbleRadians;
    reflection.touch();
  });
};

/** Opens the canopy and the bay of the nearest airframe, as they are set. */
export const useOpenings = (): void => {
  const rig = useAirframe();
  const invalidate = useThree((state) => state.invalidate);
  const isBayOpen = useJetSettings((state) => state.isBayOpen);

  useVisibleParts(rig);
  useCanopy(rig);

  useEffect(() => {
    rig?.setClip(BAY_CLIP, isBayOpen ? 1 : 0, BAY_RATE);
    invalidate();
  }, [rig, isBayOpen, invalidate]);
};
