import {
  type Bone,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Skeleton,
} from "three";
import { type Finishes, partIn } from "./joinByFinish";
import type { JetMaterial } from "./JetMaterial";
import { type BoundPart, joinToBones } from "./joinToBones";
import { lightOn } from "./partLight";

const PETAL = /^CTRL_Nozzle_\w_Petal_/;

/** The petal of a nozzle that a mesh turns with, if it is part of one. */
export const petalOf = (mesh: Object3D): Object3D | null => {
  for (let node: Object3D | null = mesh; node; node = node.parent) {
    if (PETAL.test(node.name)) return node;
  }

  return null;
};

/**
 * Joins the petals of both nozzles, which open with the throttle: thirty-six
 * of them are a draw a finish.
 * @param model Posed as it stands, with its matrices up to date
 */
export const joinPetals = (
  model: Object3D,
  meshes: readonly Mesh[],
  finishes: Finishes,
): void => {
  if (meshes.length === 0) return;

  const petals = [...new Set(meshes.map((mesh) => petalOf(mesh)!))];
  const groups = new Map<JetMaterial, BoundPart[]>();

  for (const mesh of meshes) {
    const material = finishes.get(mesh.material as MeshStandardMaterial);
    const light = lightOn(mesh.name, "underside", material.name);
    const group = groups.get(material) ?? [];

    group.push({
      ...partIn(mesh, model, light),
      bone: petals.indexOf(petalOf(mesh)!),
    });
    groups.set(material, group);
  }

  const skeleton = new Skeleton(petals as Bone[]);

  for (const [material, parts] of groups) {
    joinToBones(model, parts, skeleton, material).name =
      `NOZ_Petals_Joined_${material.name}`;
  }
};
