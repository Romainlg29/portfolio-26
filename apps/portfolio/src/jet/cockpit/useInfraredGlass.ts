import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { WebGPURenderer } from "three/webgpu";
import type { Console } from "@/consoles";
import { CONSOLE_WIDTH } from "@/consoles/regions";
import { type Gaze, recording, useSensors } from "../sensors";
import { useThermal } from "../sensors/thermal/useThermal";
import { PICTURE } from "./pages/infrared";
import { areScreensLit, useScreenPower } from "./screenPower";
import type { SensorGlass } from "./SensorGlass";
import { useCockpit } from "./useCockpit";

/**
 * Puts the infrared's picture in its page. It is taken again only when the
 * camera has turned: the hangar is as warm as it was.
 */
export const useInfraredGlass = (
  glass: SensorGlass,
  { height }: Console,
  isSeen: boolean,
): void => {
  const view = useThermal((state) => state.view);
  const isOnPage = useCockpit((state) => state.page === "infrared");
  const isLit = useScreenPower(areScreensLit);
  const isShown = view !== null && isSeen && isOnPage && isLit;
  const taken = useRef<Gaze | null>(null);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const { x, y, width } = PICTURE;

    glass.part.value.set(
      x / CONSOLE_WIDTH,
      y / height,
      (x + width) / CONSOLE_WIDTH,
      (y + PICTURE.height) / height,
    );
  }, [glass, height]);

  useEffect(() => {
    if (view) glass.picture.value = view.picture.texture;
    taken.current = null;
    invalidate();
  }, [glass, view, invalidate]);

  useEffect(() => {
    glass.isPictureShown.value = isShown ? 1 : 0;
    invalidate();
  }, [glass, isShown, invalidate]);

  useFrame(({ gl }) => {
    if (!isShown) return;

    const { gaze, isBlackHot } = useSensors.getState();

    glass.isBlackHot.value = isBlackHot ? 1 : 0;
    glass.seconds.value = recording.seconds % 60;
    if (taken.current === gaze) return;

    taken.current = gaze;
    view.take(gl as unknown as WebGPURenderer, gaze);
  });
};
