import type { WebGPURenderer } from "three/webgpu";
import type { AnimationClip, Camera, Object3D, Scene } from "three";
import { loadModel } from "@/loading";
import type { JetLevel } from "@/quality";

export type JetModel = {
  level: JetLevel;
  scene: Object3D;
  animations: readonly AnimationClip[];
};

export const loadJet = async (level: JetLevel): Promise<JetModel> => {
  const { scene, animations } = await loadModel(`/models/jet-${level}.glb`);

  return { level, scene, animations };
};

/** Compiles a model's shaders ahead, so the frame it appears in is not long. */
export const prepareJet = async (
  { scene: model }: JetModel,
  renderer: WebGPURenderer,
  camera: Camera,
  scene: Scene,
): Promise<void> => {
  await renderer.compileAsync(model, camera, scene);
};
