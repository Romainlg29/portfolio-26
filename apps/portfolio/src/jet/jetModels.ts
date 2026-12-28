import type { WebGPURenderer } from "three/webgpu";
import {
  type AnimationClip,
  type Camera,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type Scene,
} from "three";
import { ScreenMaterial } from "@/consoles/ScreenMaterial";
import { clone } from "three/addons/utils/SkeletonUtils.js";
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
import { poseInFlight, whileParked } from "./parkedPose";
import { STAND_IN } from "./visibleParts";

export type JetModel = {
  level: JetLevel;
  scene: Object3D;
  animations: readonly AnimationClip[];
};

/** The clip that opens the weapon bay. */
export const BAY_CLIP = "ANIM_Bay_Open";

const SCREEN = /^CKPT_Screen_/;
/** The material of the panels, which has all that is written on them. */
const LEGENDS = "Panel_Black";
const LEGENDS_ANISOTROPY = 8;

const standInOf = ({ scene }: JetModel): Mesh => {
  const { geometry, material, name } = scene.getObjectByName(STAND_IN) as Mesh;
  const standIn = new Mesh(geometry, material);

  standIn.name = name;

  return standIn;
};

type ReadJet = {
  parked: Object3D;
  flying: Object3D;
  animations: readonly AnimationClip[];
};

const reads = new Map<string, Promise<ReadJet>>();

const copyJet = async (file: string): Promise<ReadJet> => {
  const { scene, animations } = await loadModel(`/models/${file}.glb`);

  return { parked: scene, flying: clone(scene), animations };
};

/**
 * A jet's file, read once, with a copy of its nodes for the flying jet, whose
 * parts are joined otherwise. Both share the textures, which are most of it.
 * The copy is taken before anyone has changed a part.
 */
const readJet = (file: string): Promise<ReadJet> => {
  const known = reads.get(file) ?? copyJet(file);

  reads.set(file, known);

  return known;
};

/** @param isFlying With its gear folded away for good */
const load = async (
  level: JetLevel,
  file: string,
  isFlying = false,
): Promise<JetModel> => {
  const read = await readJet(file);
  const scene = isFlying ? read.flying : read.parked;
  const { animations } = read;
  const bayClip = animations.find(({ name }) => name === BAY_CLIP);

  // The first level is here before any other: its cockpit stands in for theirs
  let standIn =
    level === FIRST_LEVEL ? null : standInOf(await loadJet(FIRST_LEVEL));

  const prepare = async (): Promise<void> => {
    standIn ??= createStandIn(scene);
    // It bends the file's own points, which both share: once, and nobody sees
    // into the flying jet's cockpit
    if (!isFlying) bendMirrors(scene);
    switchOffScreens(scene);
    sharpenLegends(scene);
    await inSlices(joiningParts(scene, bayClip));
  };

  if (isFlying) {
    poseInFlight(scene, animations);
    await prepare();
  } else {
    await whileParked(scene, animations, prepare);
  }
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

/** What is written by the switches is read aslant, from the seat. */
const sharpenLegends = (model: Object3D): void => {
  for (const { material } of meshesOf(model)) {
    if (!(material instanceof MeshStandardMaterial)) continue;
    if (material.name !== LEGENDS) continue;

    for (const map of [material.map, material.emissiveMap]) {
      if (map) map.anisotropy = LEGENDS_ANISOTROPY;
    }
  }
};

const levels = ([0, 1, 2, 3, 4] as const).map((level) =>
  once(() => load(level, `jet-${level}`)),
);

const flying = ([0, 1, 2, 3, 4] as const).map((level) =>
  once(() => load(level, `jet-${level}`, true)),
);

/** A level of the jet as it flies: a model of its own, its gear folded away. */
export const loadFlyingJet = (level: JetLevel): Promise<JetModel> =>
  flying[level]!();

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
