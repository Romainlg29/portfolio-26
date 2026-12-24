import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useLayoutEffect } from "react";
import type { Mesh, PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useInstance } from "@/scene/useInstance";
import { FloorMaterial } from "./FloorMaterial";
import { FloorStreaks } from "./FloorStreaks";
import { useHangar } from "./hangarContext";

/** The hangar's floor, and the reflection in it. */
export const Floor: FC<{ mesh: Mesh }> = ({ mesh }) => {
  const { lighting, reflection } = useHangar();
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const streaks = useInstance(() => new FloorStreaks(reflection), [reflection]);
  const material = useInstance(
    () => new FloorMaterial(mesh, lighting, { reflection, streaks }),
    [mesh, lighting, reflection, streaks],
  );

  useLayoutEffect(() => {
    mesh.material = material;
  }, [mesh, material]);

  useFrame(({ scene, camera }) => {
    const eye = camera as PerspectiveCamera;

    if (reflection.update(renderer, scene, eye)) streaks.update(renderer);
  });

  return null;
};
