import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useRef } from "react";
import { useInstance } from "@aeronautic/core/react";
import { AT_ONCE } from "./frames";
import { isInVr } from "../vr/useVr";
import { PictureScale } from "./PictureScale";

/**
 * Draws coarser where the device falls behind. The visor is a canvas of its
 * own, and what is written there stays sharp.
 */
export const KeepsUp: FC<{ finest: number }> = ({ finest }) => {
  const setDpr = useThree((state) => state.setDpr);
  const picture = useInstance(() => new PictureScale(), []);
  const last = useRef(0);

  useFrame(() => {
    // A headset has a picture of its own, and this one is not seen
    if (isInVr()) return;

    const now = performance.now();

    if (last.current > 0 && picture.add(now - last.current)) {
      setDpr(finest * picture.scale);
    }
    last.current = now;
  }, AT_ONCE);

  return null;
};
