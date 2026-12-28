import { Box3, Material, type Mesh, type Object3D, Vector3 } from "three";
import {
  isHiddenByDefault,
  isInnerGlass,
  isPartSeen,
  SHUT,
} from "@/jet/visibleParts";
import { meshesOf } from "@/scene/meshesOf";
import { copyMesh, createLid, isOfWing } from "./breakableJet";
import { breakGeometry, type Cut } from "./breakGeometry";

/** Behind the cockpit, along the jet: ahead of the intakes and the tanks. */
const BREAKS_AT_METERS = -2.3;
const RAGGED_METERS = 0.45;

/** Over 0 on the nose. */
const cut: Cut = ({ x, y, z }) =>
  BREAKS_AT_METERS -
  z +
  (Math.sin(x * 5.3 + y * 2.1) + Math.sin(x * 11.7 - y * 7.9) * 0.6) *
    RAGGED_METERS;

/** Whether a part is seen of a jet that flies, its canopy and its bay shut. */
const isOnSkin = (root: Object3D, mesh: Mesh): boolean => {
  const { material } = mesh;

  if (material instanceof Material && isInnerGlass(material)) return false;
  for (
    let node: Object3D | null = mesh;
    node && node !== root;
    node = node.parent
  ) {
    if (isHiddenByDefault(node) || !isPartSeen(node.name, SHUT)) return false;
  }

  return true;
};

/** What a jet without its wings breaks into, each in the jet's own frame. */
export type Hull = { body: Mesh[]; nose: Mesh[] };

/**
 * Copies a jet's hull in two, with a ragged end at each. The jet itself is as it
 * was, and shares what it is drawn by.
 * @param root A jet whose wings are parts of their own
 */
export const copyHull = (root: Object3D): Hull => {
  const hull: Hull = { body: [], nose: [] };
  const rim: Vector3[] = [];

  for (const part of meshesOf(root)) {
    if ("isInstancedMesh" in part || isOfWing(part)) continue;
    if (!isOnSkin(root, part)) continue;

    const copy = copyMesh(root, part);

    copy.updateMatrix();
    // What is bound to bones has no end to tear, and is nowhere near
    const halves =
      "isSkinnedMesh" in part
        ? null
        : breakGeometry(part.geometry, copy.matrix, cut);

    if (!halves) {
      const middle = new Box3().setFromObject(copy).getCenter(new Vector3());

      hull[cut(middle) > 0 ? "nose" : "body"].push(copy);
      continue;
    }

    const nose = copy.clone();

    nose.geometry = halves.broken;
    copy.geometry = halves.kept;
    hull.nose.push(nose);
    hull.body.push(copy);
    rim.push(...halves.rim);
  }

  if (rim.length > 0) {
    const lid = createLid(rim);

    hull.nose.push(lid);
    hull.body.push(lid.clone());
  }

  return hull;
};
