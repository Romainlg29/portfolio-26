import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useRef } from "react";
import { useInstance } from "@aeronautic/core/react";
import { type QualityTier, useQuality } from "@/quality";
import { sparingRatio, useBattery, watchBattery } from "@/quality/battery";
import { firstPlaceOf, PictureScale } from "@/quality/PictureScale";
import { isFilming } from "../clips/useClip";
import { isInVr } from "../vr/useVr";
import { amountsOf, FINEST_PIXEL_RATIO } from "./amounts";
import { Extras } from "./Extras";
import { AT_ONCE } from "./frames";
import { Upkeep } from "./Upkeep";
import { tellExtras } from "./useExtras";

/** How sharp the picture can be, and is at first. */
export type Sharpness = {
  /** Device pixels a CSS pixel of the finest picture */
  finest: number;
  /** Where `PictureScale` begins */
  first: number;
};

/** What a device is trusted with, before anything is known of its frames. */
export const sharpnessOf = (tier: QualityTier): Sharpness => {
  const finest = Math.min(devicePixelRatio, FINEST_PIXEL_RATIO);

  return {
    finest,
    first: firstPlaceOf(finest, amountsOf(tier).firstPixelRatio),
  };
};

/** Device pixels a CSS pixel at first. */
export const firstRatioOf = ({ finest, first }: Sharpness): number =>
  finest * new PictureScale(first).scale;

/**
 * Has the picture be as rich and as sharp as the device keeps up with, and as its
 * battery allows: see `Upkeep`. The visor is a canvas of its own, and what is
 * written there stays sharp.
 */
export const KeepsUp: FC<Sharpness> = ({ finest, first }) => {
  const setDpr = useThree((state) => state.setDpr);
  const { firstExtras, mostExtras } = amountsOf(useQuality().tier);
  const isLow = useBattery((state) => state.isLow);
  const upkeep = useInstance(
    () =>
      new Upkeep(new Extras(firstExtras, mostExtras), new PictureScale(first)),
    [firstExtras, mostExtras, first],
  );
  const last = useRef(0);

  useEffect(() => {
    const ratio = finest * upkeep.picture.scale;

    upkeep.extras.spare(isLow);
    tellExtras(upkeep.extras.level);
    setDpr(isLow ? sparingRatio(ratio, finest) : ratio);
  }, [upkeep, isLow, finest, setDpr]);
  useEffect(() => {
    watchBattery();

    return () => tellExtras(0);
  }, []);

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
    if (passed === 0 || !upkeep.add(passed)) return;

    const ratio = finest * upkeep.picture.scale;

    tellExtras(upkeep.extras.level);
    setDpr(isLow ? sparingRatio(ratio, finest) : ratio);
  }, AT_ONCE);

  return null;
};
