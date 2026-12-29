import { useInstance } from "@aeronautic/core/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useRef } from "react";
import { isWorn } from "@/headset/useHeadset";
import { useQuality } from "@/quality";
import { sparingRatio, useBattery, watchBattery } from "@/quality/battery";
import { firstPlaceOf, PictureScale } from "@/quality/PictureScale";
import { FrameRun } from "./FrameRun";

const FINEST_PIXEL_RATIO = 2;
/** The consoles are read in this picture: any coarser, and they no longer are. */
const COARSEST_PLACE = 2;

const finestRatio = (): number =>
  Math.min(devicePixelRatio, FINEST_PIXEL_RATIO);

const createPicture = (trusted: number): PictureScale =>
  new PictureScale(firstPlaceOf(finestRatio(), trusted), COARSEST_PLACE);

/**
 * Device pixels a CSS pixel, before anything is known of the frames.
 * @param trusted The most that the device is trusted with
 */
export const firstRatioOf = (trusted: number): number =>
  finestRatio() * createPicture(trusted).scale;

/** Has the hangar be as sharp as its frames keep up with, and its battery allows. */
export const KeepsSharp: FC = () => {
  const setDpr = useThree((state) => state.setDpr);
  const { maximumPixelRatio } = useQuality();
  const isLow = useBattery((state) => state.isLow);
  const picture = useInstance(
    () => createPicture(maximumPixelRatio),
    [maximumPixelRatio],
  );
  const run = useInstance(() => new FrameRun(), []);
  const fit = useRef(() => {});

  fit.current = () => {
    const finest = finestRatio();
    const ratio = finest * picture.scale;

    setDpr(isLow ? sparingRatio(ratio, finest) : ratio);
  };

  useEffect(watchBattery, []);
  useEffect(() => fit.current(), [isLow, picture]);

  useFrame(() => {
    // A headset has a picture of its own
    if (isWorn()) return;

    const passed = run.next();

    if (passed > 0 && picture.add(passed)) fit.current();
  });

  return null;
};
