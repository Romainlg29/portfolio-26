import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useRef } from "react";
import { useQuality } from "@/quality";
import { isFilming } from "../clips/useClip";
import { useInstance } from "@aeronautic/core/react";
import { isInVr } from "../vr/useVr";
import { amounts } from "./amounts";
import { Extras } from "./Extras";
import { AT_ONCE } from "./frames";
import { PictureScale } from "./PictureScale";
import { tellExtras } from "./useExtras";

/**
 * Leaves out the extras where the device falls behind, and only once they are
 * gone draws coarser. The visor is a canvas of its own, and what is written
 * there stays sharp.
 */
export const KeepsUp: FC<{ finest: number }> = ({ finest }) => {
  const setDpr = useThree((state) => state.setDpr);
  const { hasGlassEffects } = amounts[useQuality().tier];
  const picture = useInstance(() => new PictureScale(), []);
  const extras = useInstance(() => new Extras(), []);
  const last = useRef(0);

  useEffect(() => () => tellExtras(false), []);

  useFrame(() => {
    // A headset has a picture of its own, and this one is not seen
    if (isInVr()) return;
    // A clip takes as long as it takes, and is as fine as it was asked for
    if (isFilming()) {
      last.current = 0;

      return;
    }

    // When the screen began this frame, and not when the page came to it: only so
    // are frames whole steps of the screen's, by which `Extras` tells its rate
    const now = Number(document.timeline.currentTime ?? performance.now());
    const passed = last.current > 0 ? now - last.current : 0;

    last.current = now;
    if (passed === 0) return;

    if (hasGlassEffects && extras.add(passed, picture.scale === 1)) {
      tellExtras(extras.isOn);
    }
    if (!extras.isOn && picture.add(passed)) setDpr(finest * picture.scale);
  }, AT_ONCE);

  return null;
};
