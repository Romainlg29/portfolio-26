import {
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  type Matrix4,
  type Mesh,
  type MeshStandardMaterial,
  Vector3,
} from "three";
import { finish, type Steps } from "@/scene/steps";
import type { PartLight } from "./partLight";

/** A mesh, and where it stands in the frame it is joined in. */
export type JoinedPart = { mesh: Mesh; matrix: Matrix4; light?: PartLight };

const LARGEST_BYTE = 255;
const LARGEST_SHORT = 32767;
const RGBA = 4;

const point = new Vector3();
const facing = new Vector3();
const normalMatrix = new Matrix3();

/** The attributes of all the parts, 36 bytes a point. */
type Target = {
  position: Float32Array;
  /** In a byte it turns by half a degree, a ripple in a long highlight */
  normal: Int16Array;
  uv: Float32Array;
  /** The square root of the colour, which a byte holds better, then roughness */
  paint: Uint8Array;
  /**
   * The metalness, how much of the open it sees, the lamps' light, then how
   * much of the open it loses when the bay's doors open: with any, its lamps
   * come on only then
   */
  surface: Uint8Array;
};

const createTarget = (count: number): Target => ({
  position: new Float32Array(count * 3),
  normal: new Int16Array(count * 3),
  uv: new Float32Array(count * 2),
  paint: new Uint8Array(count * 4),
  surface: new Uint8Array(count * 4),
});

const rootByte = (share: number): number =>
  Math.round(Math.sqrt(Math.min(share, 1)) * LARGEST_BYTE);

const writePlaces = (
  target: Target,
  { mesh, matrix }: JoinedPart,
  start: number,
): void => {
  const { position, normal } = mesh.geometry.attributes;

  normalMatrix.getNormalMatrix(matrix);

  for (let i = 0; i < position!.count; i += 1) {
    const at = (start + i) * 3;

    point.fromBufferAttribute(position!, i).applyMatrix4(matrix);
    target.position[at] = point.x;
    target.position[at + 1] = point.y;
    target.position[at + 2] = point.z;

    point.fromBufferAttribute(normal!, i).applyNormalMatrix(normalMatrix);
    target.normal[at] = Math.round(point.x * LARGEST_SHORT);
    target.normal[at + 1] = Math.round(point.y * LARGEST_SHORT);
    target.normal[at + 2] = Math.round(point.z * LARGEST_SHORT);
  }
};

const writeFinish = (
  target: Target,
  { mesh, light }: JoinedPart,
  start: number,
): void => {
  const { position, uv, color } = mesh.geometry.attributes;
  const material = mesh.material as MeshStandardMaterial;
  const { r: red, g: green, b: blue } = material.color;
  const roughness = Math.round(material.roughness * LARGEST_BYTE);
  const metalness = Math.round(material.metalness * LARGEST_BYTE);
  const { share = 1, shareWhenOpen = share } = light ?? {};
  const lostWhenOpen = Math.round((1 - shareWhenOpen / share) * LARGEST_BYTE);

  for (let i = 0; i < position!.count; i += 1) {
    const at = (start + i) * 4;
    // The model's own tint is darkened by its shade, which its alpha is
    const shade = color?.itemSize === RGBA ? color.getW(i) : 1;
    const tint = shade > 0 ? 1 / shade : 0;

    target.paint[at] = rootByte(red * (color?.getX(i) ?? 1) * tint);
    target.paint[at + 1] = rootByte(green * (color?.getY(i) ?? 1) * tint);
    target.paint[at + 2] = rootByte(blue * (color?.getZ(i) ?? 1) * tint);
    target.paint[at + 3] = roughness;
    target.surface[at] = metalness;
    target.surface[at + 1] = Math.round(shade * share * LARGEST_BYTE);
    target.surface[at + 3] = lostWhenOpen;

    if (uv) {
      target.uv[(start + i) * 2] = uv.getX(i);
      target.uv[(start + i) * 2 + 1] = uv.getY(i);
    }
  }
};

/** Bakes what depends on where a point is: the jet's own lamps, and its shade. */
const writeLight = (
  target: Target,
  { mesh, light }: JoinedPart,
  start: number,
): void => {
  if (!light?.lampAt && !light?.shadeAt) return;

  const { position, normal } = mesh.geometry.attributes;

  normalMatrix.getNormalMatrix(mesh.matrixWorld);

  for (let i = 0; i < position!.count; i += 1) {
    point.fromBufferAttribute(position!, i).applyMatrix4(mesh.matrixWorld);
    facing.fromBufferAttribute(normal!, i).applyNormalMatrix(normalMatrix);

    const at = (start + i) * RGBA;

    if (light.shadeAt) {
      target.surface[at + 1]! *= light.shadeAt(point, facing);
    }
    if (light.lampAt) {
      target.surface[at + 2] = Math.round(
        light.lampAt(point, facing) * LARGEST_BYTE,
      );
    }
  }
};

const cornersOf = ({ mesh }: JoinedPart): number =>
  mesh.geometry.index?.count ?? mesh.geometry.attributes.position!.count;

/** A part's triangles, turned back round when its matrix mirrors them. */
const writeTriangles = (
  target: Uint32Array,
  { mesh, matrix }: JoinedPart,
  at: number,
  start: number,
): void => {
  const { index } = mesh.geometry;
  const isMirrored = matrix.determinant() < 0;
  const count = cornersOf({ mesh, matrix });

  for (let i = 0; i < count; i += 1) {
    const corner = i % 3;
    const read = isMirrored && corner > 0 ? i + 3 - corner * 2 : i;

    target[at + i] = start + (index ? index.getX(read) : read);
  }
};

/** Joins parts into one geometry, a part a step: see `joinGeometry`. */
export const joiningGeometry = function* (
  parts: readonly JoinedPart[],
): Steps<BufferGeometry> {
  let points = 0;
  let corners = 0;

  for (const part of parts) {
    points += part.mesh.geometry.attributes.position!.count;
    corners += cornersOf(part);
  }

  const target = createTarget(points);
  const triangles = new Uint32Array(corners);
  const geometry = new BufferGeometry();
  let start = 0;
  let at = 0;

  for (const part of parts) {
    writePlaces(target, part, start);
    writeFinish(target, part, start);
    writeLight(target, part, start);
    writeTriangles(triangles, part, at, start);
    start += part.mesh.geometry.attributes.position!.count;
    at += cornersOf(part);
    yield;
  }

  geometry.setIndex(new BufferAttribute(triangles, 1));
  geometry.setAttribute("position", new BufferAttribute(target.position, 3));
  geometry.setAttribute("normal", new BufferAttribute(target.normal, 3, true));
  geometry.setAttribute("uv", new BufferAttribute(target.uv, 2));
  geometry.setAttribute("paint", new BufferAttribute(target.paint, 4, true));
  geometry.setAttribute(
    "surface",
    new BufferAttribute(target.surface, 4, true),
  );

  return geometry;
};

/** Joins parts into one geometry, each point knowing the finish it had. */
export const joinGeometry = (parts: readonly JoinedPart[]): BufferGeometry =>
  finish(joiningGeometry(parts));
