import {
  Box3,
  type Bone,
  BufferAttribute,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Skeleton,
  SkinnedMesh,
} from "three";
import { finishKey } from "../JetMaterial";
import { partIn } from "../joinByFinish";
import { joinGeometry, type JoinedPart } from "../joinGeometry";
import { lightOn } from "../partLight";
import { ControlMaterial } from "./ControlMaterial";

/** The rig's groups that the pilot's hands and feet move. */
const HANDLED_GROUPS = new Set([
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

/** Binds each part whole to the control it turns with. */
const bindParts = (
  parts: readonly (JoinedPart & { bone: number })[],
): { bones: Uint8Array; weights: Uint8Array } => {
  const counts = parts.map(
    ({ mesh }) => mesh.geometry.attributes.position!.count,
  );
  const points = counts.reduce((sum, count) => sum + count, 0);
  const bones = new Uint8Array(points * 4);
  const weights = new Uint8Array(points * 4);
  let start = 0;

  for (const [index, { bone }] of parts.entries()) {
    for (let i = start; i < start + counts[index]!; i += 1) {
      bones[i * 4] = bone;
      weights[i * 4] = 255;
    }
    start += counts[index]!;
  }

  return { bones, weights };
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
  const groups = new Map<string, (JoinedPart & { bone: number })[]>();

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
    const { bones, weights } = bindParts(parts);
    const geometry = joinGeometry(parts);
    const source = parts[0]!.mesh.material as MeshStandardMaterial;
    const joined = new SkinnedMesh(geometry, new ControlMaterial(source));

    geometry.setAttribute("skinIndex", new BufferAttribute(bones, 4));
    geometry.setAttribute("skinWeight", new BufferAttribute(weights, 4, true));
    joined.name = `CKPT_Controls_${source.name}`;
    // Its bounds would be those of the pose it was joined in
    joined.frustumCulled = false;
    model.add(joined);
    joined.bind(skeleton, model.matrixWorld.clone());
  }
};
