import type { WebGPURenderer } from "three/webgpu";
import {
  type AnimationClip,
  type Camera,
  Mesh,
  type Object3D,
  type Scene,
} from "three";
import { ScreenMaterial } from "@/consoles/ScreenMaterial";
import { loadModel } from "@/loading";
import { FIRST_LEVEL, type JetLevel } from "@/quality";
import { meshesOf } from "@/scene/meshesOf";
import { once } from "@/scene/once";
import { plainBlack } from "@/scene/plainTextures";
import { compilePasses } from "@/scene/rehearse";
import { inSlices } from "@/scene/steps";
import { bendMirrors } from "./bendMirrors";
import { createStandIn } from "./cockpitStandIn";
import { joiningParts } from "./joinParts";
import { whileParked } from "./parkedPose";
import { STAND_IN } from "./visibleParts";

export type JetModel = {
  level: JetLevel;
  scene: Object3D;
  animations: readonly AnimationClip[];
};

/** The clip that opens the weapon bay. */
export const BAY_CLIP = "ANIM_Bay_Open";

const SCREEN = /^CKPT_Screen_/;

const standInOf = ({ scene }: JetModel): Mesh => {
  const { geometry, material, name } = scene.getObjectByName(STAND_IN) as Mesh;
  const standIn = new Mesh(geometry, material);

  standIn.name = name;

  return standIn;
};

const load = async (level: JetLevel, file: string): Promise<JetModel> => {
  const { scene, animations } = await loadModel(`/models/${file}.glb`);
  const bayClip = animations.find(({ name }) => name === BAY_CLIP);

  // The first level is here before any other: its cockpit stands in for theirs
  let standIn =
    level === FIRST_LEVEL ? null : standInOf(await loadJet(FIRST_LEVEL));

  await whileParked(scene, animations, async () => {
    standIn ??= createStandIn(scene);
    bendMirrors(scene);
    switchOffScreens(scene);
    await inSlices(joiningParts(scene, bayClip));
  });
  scene.add(standIn!);

  return { level, scene, animations };
};

/** Its screens are the monitors' switched off, until the cockpit lights them. */
const switchOffScreens = (model: Object3D): void => {
  const dark = new ScreenMaterial(plainBlack, 1);

  for (const mesh of meshesOf(model)) {
    if (SCREEN.test(mesh.name)) mesh.material = dark;
  }
};

const levels = ([0, 1, 2, 3, 4] as const).map((level) =>
  once(() => load(level, `jet-${level}`)),
);

/** Level 3 without its finish, a tenth of the first level: only to be traced. */
export const loadJetToTrace = once(() => load(3, "jet-plan"));

/** Loads a level of the jet, its parts joined: once, however many ask. */
export const loadJet = (level: JetLevel): Promise<JetModel> => levels[level]!();

/** The jet of the first picture. */
export const loadFirstJet = (): Promise<JetModel> => loadJet(FIRST_LEVEL);

/** Makes all of a model's pipelines ahead, its insides' with them. */
export const prepareJet = async (
  { scene: model }: JetModel,
  renderer: WebGPURenderer,
  camera: Camera,
  scene: Scene,
): Promise<void> => {
  await compilePasses(renderer, [{ scene: model, camera, target: null }], {
    inScene: scene,
    isAll: true,
  });
};
