import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useLayoutEffect } from "react";
import type { Mesh, PerspectiveCamera } from "three";
import { pictureEye } from "@/headset/PictureEye";
import { useQuality } from "@/quality";
import { useInstance } from "@aeronautic/core/react";
import { FloorMaterial } from "./FloorMaterial";
import { FloorStreaks, LAMP_STRETCH, SHAPE_STRETCH } from "./FloorStreaks";
import { useHangar } from "./hangarContext";

/** The hangar's floor, and the reflection in it. */
export const Floor: FC<{ mesh: Mesh }> = ({ mesh }) => {
  const { lighting, reflection } = useHangar();
  const { hasFineRipples } = useQuality();
  const renderer = useThree((state) => state.renderer);
  const streaks = useInstance(
    () => new FloorStreaks(reflection, LAMP_STRETCH),
    [reflection],
  );
  const shapes = useInstance(
    () => new FloorStreaks(reflection, SHAPE_STRETCH),
    [reflection],
  );
  const material = useInstance(
    () =>
      new FloorMaterial(
        mesh,
        lighting,
        { reflection, streaks, shapes },
        hasFineRipples,
      ),
    [mesh, lighting, reflection, streaks, shapes, hasFineRipples],
  );

  useLayoutEffect(() => {
    mesh.material = material;
  }, [mesh, material]);

  useFrame(({ scene, camera }) => {
    const eye = pictureEye.of(camera as PerspectiveCamera);

    if (!pictureEye.isDue) return;
    if (!reflection.update(renderer, scene, eye)) return;

    streaks.update(renderer);
    shapes.update(renderer);
  });

  return null;
};
