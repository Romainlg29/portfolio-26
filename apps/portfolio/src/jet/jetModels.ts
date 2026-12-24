import type { WebGPURenderer } from "three/webgpu";
import type { AnimationClip, Camera, Object3D, Scene } from "three";
import { loadModel, loadTiled } from "@/loading";
import type { JetLevel } from "@/quality";
import { once } from "@/scene/once";
import { Finishes } from "./joinByFinish";
import { joinParts } from "./joinParts";
import { whileParked } from "./parkedPose";

export type JetModel = {
  level: JetLevel;
  scene: Object3D;
  animations: readonly AnimationClip[];
};

/** The clip that opens the weapon bay. */
export const BAY_CLIP = "ANIM_Bay_Open";

const GRAIN = "/textures/jet/airframe_grain.webp";

const load = async (level: JetLevel): Promise<JetModel> => {
  const [{ scene, animations }, grain] = await Promise.all([
    loadModel(`/models/jet-${level}.glb`),
    level === 0 ? loadTiled(GRAIN) : null,
  ]);
  const bayClip = animations.find(({ name }) => name === BAY_CLIP);

  whileParked(scene, animations, () =>
    joinParts(scene, bayClip, new Finishes(grain)),
  );

  return { level, scene, animations };
};

const levels = ([0, 1, 2, 3, 4] as const).map((level) =>
  once(() => load(level)),
);

/** Loads a level of the jet, its parts joined: once, however many ask. */
export const loadJet = (level: JetLevel): Promise<JetModel> => levels[level]!();

/** Compiles a model's shaders ahead, so the frame it appears in is not long. */
export const prepareJet = async (
  { scene: model }: JetModel,
  renderer: WebGPURenderer,
  camera: Camera,
  scene: Scene,
): Promise<void> => {
  await renderer.compileAsync(model, camera, scene);
};
