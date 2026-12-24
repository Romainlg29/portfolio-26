import {
  BufferAttribute,
  Matrix3,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Vector3,
} from "three";
import { meshesOf } from "@/scene/meshesOf";

/** The canopy's bow, whose only bright metal is its three mirrors. */
const BOW = /^CKPT_CanopyTrim/;
/** Theirs at the finest level, and at the one after it, which merges metals. */
const MIRROR_METALS = ["Metal_Chrome", "Metal_Steel"] as const;
const MIRROR_ROUGHNESS = 0.05;
/** How much a mirror's normal turns for each metre from its middle. */
const BEND = 2.6;
/** Tipped up, for the pilot to see the hangar over the jet's back. */
const TIP = 0.09;

const normal = new Vector3();
const toWorld = new Matrix3();
const toMesh = new Matrix3();

const isOnBow = ({ name, parent }: Mesh): boolean =>
  BOW.test(name) || BOW.test(parent?.name ?? "");

const metalOf = ({ material }: Mesh): string =>
  (material as MeshStandardMaterial).name;

const findMirrors = (model: Object3D): Mesh[] => {
  const bow = meshesOf(model).filter((mesh) => isOnBow(mesh));
  const metal = MIRROR_METALS.find((name) =>
    bow.some((mesh) => metalOf(mesh) === name),
  );

  return bow.filter((mesh) => metalOf(mesh) === metal);
};

const polish = (mesh: Mesh): void => {
  const polished = (mesh.material as MeshStandardMaterial).clone();

  polished.roughness = MIRROR_ROUGHNESS;
  mesh.material = polished;
};

/** Which way a point of a flat mirror faces, for points of one to be found. */
const facingOf = (mesh: Mesh, index: number): string =>
  normal
    .fromBufferAttribute(mesh.geometry.attributes.normal!, index)
    .toArray()
    .map((share) => share.toFixed(1))
    .join(" ");

/** Turns the normals of one mirror out from its middle, in the jet's frame. */
const bendMirror = (
  { geometry, matrixWorld }: Mesh,
  points: readonly number[],
  bent: Float32Array,
): void => {
  const { position, normal: flat } = geometry.attributes;
  const places = points.map((index) =>
    new Vector3()
      .fromBufferAttribute(position!, index)
      .applyMatrix4(matrixWorld),
  );
  const middle = places
    .reduce((sum, place) => sum.add(place), new Vector3())
    .divideScalar(places.length);

  toWorld.getNormalMatrix(matrixWorld);
  toMesh.setFromMatrix4(matrixWorld).transpose();

  for (const [order, index] of points.entries()) {
    normal
      .fromBufferAttribute(flat!, index)
      .applyNormalMatrix(toWorld)
      .addScaledVector(places[order]!.sub(middle), BEND);
    normal.y += TIP;
    normal
      .applyMatrix3(toMesh)
      .normalize()
      .toArray(bent, index * 3);
  }
};

const bendAll = (mesh: Mesh): void => {
  const { count } = mesh.geometry.attributes.position!;
  const mirrors = new Map<string, number[]>();
  const bent = new Float32Array(count * 3);

  for (let i = 0; i < count; i += 1) {
    const facing = facingOf(mesh, i);
    const points = mirrors.get(facing) ?? [];

    points.push(i);
    mirrors.set(facing, points);
  }
  for (const points of mirrors.values()) bendMirror(mesh, points, bent);

  mesh.geometry.setAttribute("normal", new BufferAttribute(bent, 3));
};

/**
 * Bends the light of the canopy's mirrors as a fighter's are: flat, each sees
 * so little of the hangar that it is one grey.
 * @param model With its matrices up to date
 */
export const bendMirrors = (model: Object3D): void => {
  for (const mesh of findMirrors(model)) {
    polish(mesh);
    bendAll(mesh);
  }
};
