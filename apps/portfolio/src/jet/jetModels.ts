import type { WebGPURenderer } from "three/webgpu";
import {
  type AnimationClip,
  type Camera,
  Mesh,
  type Object3D,
  type Scene,
} from "three";
import { loadModel } from "@/loading";
import type { JetLevel } from "@/quality";
import { once } from "@/scene/once";
import { bendMirrors } from "./bendMirrors";
import { createStandIn } from "./cockpitStandIn";
import { Finishes } from "./joinByFinish";
import { joinParts } from "./joinParts";
import { whileParked } from "./parkedPose";
import { STAND_IN } from "./visibleParts";

export type JetModel = {
  level: JetLevel;
  scene: Object3D;
  animations: readonly AnimationClip[];
};

/**
 * The lightest level that stands on its wheels, at 800 kB: the ones after it
 * are for a jet in flight, and have no landing gear.
 */
export const FIRST_LEVEL: JetLevel = 2;

/** The clip that opens the weapon bay. */
export const BAY_CLIP = "ANIM_Bay_Open";

const standInOf = ({ scene }: JetModel): Mesh => {
  const { geometry, material, name } = scene.getObjectByName(STAND_IN) as Mesh;
  const standIn = new Mesh(geometry, material);

  standIn.name = name;

  return standIn;
};

const load = async (level: JetLevel): Promise<JetModel> => {
  const { scene, animations } = await loadModel(`/models/jet-${level}.glb`);
  const bayClip = animations.find(({ name }) => name === BAY_CLIP);

  // The first level is here before any other: its cockpit stands in for theirs
  let standIn =
    level === FIRST_LEVEL ? null : standInOf(await loadJet(FIRST_LEVEL));

  whileParked(scene, animations, () => {
    standIn ??= createStandIn(scene);
    bendMirrors(scene);
    joinParts(scene, bayClip, new Finishes());
  });
  scene.add(standIn!);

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
