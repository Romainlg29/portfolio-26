import type { Camera, Object3D } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { compilePasses } from "@/scene/rehearse";
import { PILOT_JET, wearGhost } from "./ghost";

/** Makes what the visitor's jet is drawn with once they see through it. */
export const compileGhost = async (
  renderer: WebGPURenderer,
  scene: Object3D,
  camera: Camera,
): Promise<void> => {
  const jet = scene.getObjectByName(PILOT_JET);

  if (!jet) return;

  const putBack = wearGhost(jet);

  try {
    await compilePasses(renderer, [{ scene: jet, camera, target: null }], {
      inScene: scene,
      isAll: true,
    });
  } finally {
    putBack();
  }
};
