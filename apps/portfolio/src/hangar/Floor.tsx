import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useLayoutEffect } from "react";
import type { Mesh, PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useQuality } from "@/quality";
import { useInstance } from "@/scene/useInstance";
import { FloorMaterial } from "./FloorMaterial";
import { useHangar } from "./hangarContext";

/** The hangar's floor, and the reflection in it. */
export const Floor: FC<{ mesh: Mesh }> = ({ mesh }) => {
  const { lighting, reflection } = useHangar();
  const { reflectionSamples } = useQuality();
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const material = useInstance(
    () => new FloorMaterial(mesh, lighting, reflection, reflectionSamples),
    [mesh, lighting, reflection, reflectionSamples],
  );

  useLayoutEffect(() => {
    mesh.material = material;
  }, [mesh, material]);

  useFrame(({ scene, camera }) => {
    reflection.update(renderer, scene, camera as PerspectiveCamera);
  });

  return null;
};
