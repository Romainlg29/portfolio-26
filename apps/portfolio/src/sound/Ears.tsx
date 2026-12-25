import type { ControlRig } from "@aeronautic/controls";
import { useAirframe } from "@aeronautic/controls/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { MotionWatch } from "./MotionWatch";
import { type MovingPart, movingParts } from "./movingParts";
import { player } from "./SoundPlayer";

/**
 * Has the hangar heard from the camera, in each frame that is drawn. It asks
 * for none: what is heard goes on by itself while the picture is still.
 */
export const Ears: FC = () => {
  const camera = useThree((state) => state.camera);

  useEffect(() => player.hearFrom(camera), [camera]);
  useFrame(() => player.update());

  return null;
};

/** Where a part is, 0 to 1 of its travel. @hot */
const readShare = (
  rig: ControlRig,
  { nodes, clip }: MovingPart,
  index: number,
): number => {
  if (clip !== undefined) return rig.clips.get(clip)?.position ?? 0;

  const name = nodes![index]!;
  const surface = rig.surface(name);

  return surface
    ? (rig.value(name) - surface.min) / (surface.max - surface.min)
    : 0;
};

/** A frame that came late is not a part that moved fast. */
const LONGEST_SECONDS = 0.1;
const SHORTEST_SECONDS = 1 / 240;

const useMotions = (rig: ControlRig | null): void => {
  useEffect(() => {
    if (!rig) return;

    const watch = new MotionWatch(movingParts, (part, index) =>
      readShare(rig, part, index),
    );
    let last = performance.now();

    return rig.onMoved(() => {
      const now = performance.now();
      const seconds = (now - last) / 1000;

      last = now;
      watch.step(
        Math.min(LONGEST_SECONDS, Math.max(SHORTEST_SECONDS, seconds)),
        player.move,
      );
    });
  }, [rig]);
};

/** Has the parts of the nearest airframe heard as they move. */
export const MovingParts: FC = () => {
  useMotions(useAirframe());

  return null;
};
