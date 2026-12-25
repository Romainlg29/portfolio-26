import {
  BufferAttribute,
  type Material,
  type Object3D,
  type Skeleton,
  SkinnedMesh,
} from "three";
import { joinGeometry, type JoinedPart } from "./joinGeometry";

/** A part, and which bone it turns with. */
export type BoundPart = JoinedPart & { bone: number };

/** Room for the cockpit's controls, the most there are, and a few more. */
const BONES = 96;

/**
 * Fills a skeleton up to the same number for all of them: a shader has it
 * written in, and there would be one for the petals and one for the controls.
 */
const makeRoom = (skeleton: Skeleton): void => {
  if (skeleton.bones.length >= BONES) return;

  const missing = BONES - skeleton.bones.length;

  // Three takes one that is not there for one that stands still
  skeleton.bones.push(...Array.from({ length: missing }, () => null as never));
  skeleton.boneInverses = [];
  skeleton.init();
};

/** Binds each part whole to its bone. */
const bindParts = (
  parts: readonly BoundPart[],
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
 * Joins parts that move by themselves in one draw, each bound to what turns it
 * as skin is to a bone.
 * @param model Posed as it stands, with its matrices up to date
 * @param parts Placed in the model's frame
 */
export const joinToBones = (
  model: Object3D,
  parts: readonly BoundPart[],
  skeleton: Skeleton,
  material: Material,
): SkinnedMesh => {
  const { bones, weights } = bindParts(parts);
  const geometry = joinGeometry(parts);
  const joined = new SkinnedMesh(geometry, material);

  geometry.setAttribute("skinIndex", new BufferAttribute(bones, 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(weights, 4, true));
  // Its bounds would be those of the pose it was joined in
  joined.frustumCulled = false;
  model.add(joined);
  makeRoom(skeleton);
  joined.bind(skeleton, model.matrixWorld.clone());

  return joined;
};
