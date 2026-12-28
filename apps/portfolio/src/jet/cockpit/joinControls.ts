import {
  Box3,
  type Bone,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Skeleton,
} from "three";
import { finishKey } from "../JetMaterial";
import { partIn } from "../joinByFinish";
import { type BoundPart, joinToBones } from "../joinToBones";
import { lightOn } from "../partLight";
import { ControlMaterial } from "./ControlMaterial";

/** The rig's groups that the pilot's hands and feet move, and the compass. */
const HANDLED_GROUPS = new Set([
  "compass",
  "console_buttons",
  "guards",
  "knobs",
  "levers",
  "panel_buttons",
  "pedals",
  "stick",
  "stick_grip",
  "throttle",
  "throttle_grip",
  "toggles",
]);

/** Where what a control is made of lies, in its own frame, metres. */
type ControlExtras = { group?: string; touchBox?: Box3; boneIndex?: number };

const extrasOf = (node: Object3D): ControlExtras => node.userData;

const isHandled = (node: Object3D): boolean =>
  node.name.startsWith("CTRL_") &&
  HANDLED_GROUPS.has(extrasOf(node).group ?? "");

/** The control a mesh turns with, if it is part of one. */
export const controlOf = (mesh: Object3D): Object3D | null => {
  for (let node: Object3D | null = mesh; node; node = node.parent) {
    if (isHandled(node)) return node;
  }

  return null;
};

/** Where a control can be pressed, in its own frame, once it is joined. */
export const touchBoxOf = (control: Object3D): Box3 | null =>
  extrasOf(control).touchBox ?? null;

/** Its place among the bones, for its finish to know when it is lit. */
export const boneIndexOf = (control: Object3D): number | null =>
  extrasOf(control).boneIndex ?? null;

const box = new Box3();

const growTouchBox = (control: Object3D, mesh: Mesh): void => {
  const extras = extrasOf(control);

  mesh.geometry.computeBoundingBox();
  box
    .copy(mesh.geometry.boundingBox!)
    .applyMatrix4(partIn(mesh, control).matrix);
  extras.touchBox = (extras.touchBox ?? new Box3()).union(box);
};

/**
 * Joins the cockpit's controls by finish, each part bound to its own `CTRL_`
 * node as skin is to a bone: thirty switches that move by themselves are a
 * draw a finish, and not one each.
 * @param model Posed as it stands, with its matrices up to date
 * @returns The meshes it stands for, already taken out
 */
export const joinControls = (
  model: Object3D,
  meshes: readonly Mesh[],
): void => {
  const controls = [...new Set(meshes.map((mesh) => controlOf(mesh)!))];
  const groups = new Map<string, BoundPart[]>();

  if (controls.length === 0) return;

  for (const mesh of meshes) {
    const material = mesh.material as MeshStandardMaterial;
    const control = controlOf(mesh)!;
    const bone = controls.indexOf(control);
    const key = finishKey(material);
    const light = lightOn(mesh.name, "cockpit", material.name);
    const group = groups.get(key) ?? [];

    group.push({ ...partIn(mesh, model, light), bone });
    groups.set(key, group);
    extrasOf(control).boneIndex = bone;
    growTouchBox(control, mesh);
  }

  const skeleton = new Skeleton(controls as Bone[]);

  for (const parts of groups.values()) {
    const source = parts[0]!.mesh.material as MeshStandardMaterial;
    const material = new ControlMaterial(source);

    joinToBones(model, parts, skeleton, material).name =
      `CKPT_Controls_${source.name}`;
  }
};
