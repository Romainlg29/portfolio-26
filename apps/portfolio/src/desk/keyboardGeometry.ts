import {
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  type Mesh,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { KeyPart } from "./deskParts";

const point = new Vector3();
const normalMatrix = new Matrix3();

/** The middle of the legends' first cell, which is empty: the cap's own. */
const BLANK_ACROSS = 0.5 / 12;
const BLANK_DOWN = 0.5 / 10;
const CELL_TOLERANCE = 0.01;

/**
 * A key's texture coordinates, its legend moved to its own cell. Every key's
 * mesh has the first cell's legend, over a cap laid on one blank point.
 */
const placeLegend = (
  mesh: Mesh,
  [cellAcross, cellDown]: KeyPart["legendOffset"],
): Float32Array => {
  const uvs = mesh.geometry.getAttribute("uv");
  const placed = new Float32Array(uvs.count * 2);

  for (let i = 0; i < uvs.count; i += 1) {
    const across = uvs.getX(i);
    const down = uvs.getY(i);
    const isCap =
      Math.abs(across - BLANK_ACROSS) < CELL_TOLERANCE &&
      Math.abs(down - BLANK_DOWN) < CELL_TOLERANCE;

    placed[i * 2] = isCap ? across : across + cellAcross;
    placed[i * 2 + 1] = isCap ? down : down + cellDown;
  }

  return placed;
};

/** A key's points in the scene's frame, unpacked, marked with their key. */
const bake = (
  { mesh, travelMeters, legendOffset }: KeyPart,
  index: number,
): BufferGeometry => {
  const source = mesh.geometry;
  const { position, normal } = source.attributes;
  const count = position!.count;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const keys = new Float32Array(count * 2);
  const geometry = new BufferGeometry();

  mesh.updateMatrix();
  normalMatrix.getNormalMatrix(mesh.matrix);

  for (let i = 0; i < count; i += 1) {
    point.fromBufferAttribute(position!, i).applyMatrix4(mesh.matrix);
    point.toArray(positions, i * 3);
    point.fromBufferAttribute(normal!, i).applyNormalMatrix(normalMatrix);
    point.toArray(normals, i * 3);
    keys[i * 2] = index;
    keys[i * 2 + 1] = travelMeters;
  }

  geometry.setIndex(source.index);
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute(
    "uv",
    new BufferAttribute(placeLegend(mesh, legendOffset), 2),
  );
  geometry.setAttribute("key", new BufferAttribute(keys, 2));

  return geometry;
};

/**
 * Joins every key into one mesh, so the keyboard is one draw however many
 * keys move: each vertex knows its key and how far that key travels.
 */
export const joinKeys = (keys: readonly KeyPart[]): BufferGeometry =>
  mergeGeometries(keys.map((key, index) => bake(key, index)));

/** The key a face of the joined mesh belongs to. */
export const keyOfFace = (
  geometry: BufferGeometry,
  faceIndex: number,
): number => {
  const vertex = geometry.index?.getX(faceIndex * 3) ?? faceIndex * 3;

  return geometry.getAttribute("key").getX(vertex);
};
