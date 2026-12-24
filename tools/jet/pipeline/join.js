// Meshes that never move apart, joined into one, and the nodes that held them
// taken out: a draw call a material for each thing that moves

import { MathUtils } from "@gltf-transform/core";
import { joinPrimitives, transformPrimitive, compactPrimitive } from "@gltf-transform/functions";
import { isAnimated, isProtected, partOf } from "./names.js";
import { invert, multiply } from "./matrices.js";

/** The nearest node above that has to stay. */
const ownerOf = (node, level) => {
  let at = node.getParentNode();

  while (at && !isProtected(at, level)) at = at.getParentNode();

  return at;
};

const relativeTo = (node, owner) =>
  owner ? multiply(invert(owner.getWorldMatrix()), node.getWorldMatrix()) : node.getWorldMatrix();

/** Only like can be joined with like. */
const kindOf = (primitive) => {
  const attributes = primitive
    .listSemantics()
    .toSorted()
    .map((semantic) => {
      const attribute = primitive.getAttribute(semantic);

      return `${semantic}:${attribute.getType()}:${attribute.getComponentType()}`;
    });

  return `${primitive.getMode()}|${attributes.join()}`;
};

const groupBy = (items, key) => {
  const groups = new Map();

  for (const item of items) {
    const at = key(item);

    if (groups.has(at)) groups.get(at).push(item);
    else groups.set(at, [item]);
  }

  return groups;
};

/** A node's primitives, moved into its owner's frame. */
const movedPrimitives = (node, owner) => {
  const matrix = relativeTo(node, owner);

  return node
    .getMesh()
    .listPrimitives()
    .map((primitive) => {
      // On its own vertices: a repeated part is moved once a node
      const moved = compactPrimitive(primitive.clone());

      transformPrimitive(moved, matrix);

      return moved;
    });
};

/** White where nothing is shaded, so a part that is and one that isn't still join. */
const shadeAlike = (document, primitives) => {
  const shaded = primitives.find((each) => each.getAttribute("COLOR_0"))?.getAttribute("COLOR_0");

  if (!shaded) return;

  const channels = shaded.getElementSize();

  for (const primitive of primitives) {
    if (primitive.getAttribute("COLOR_0")) continue;

    const count = primitive.getAttribute("POSITION").getCount();
    const white = shaded.getNormalized() ? 2 ** (8 * shaded.getComponentSize()) - 1 : 1;
    const Values = shaded.getArray().constructor;

    primitive.setAttribute(
      "COLOR_0",
      document
        .createAccessor()
        .setType(shaded.getType())
        .setNormalized(shaded.getNormalized())
        .setArray(new Values(count * channels).fill(white)),
    );
  }
};

const triangleCount = (node) =>
  node
    .getMesh()
    .listPrimitives()
    .reduce((sum, primitive) => sum + (primitive.getIndices()?.getCount() ?? 0), 0);

const joinNodes = (document, nodes, owner) => {
  const largest = nodes.reduce((best, node) =>
    triangleCount(node) > triangleCount(best) ? node : best,
  );
  const name = largest.getName();
  const mesh = document.createMesh(name);
  const primitives = nodes.flatMap((node) => movedPrimitives(node, owner));

  for (const alike of groupBy(primitives, (each) => each.getMaterial()).values()) {
    shadeAlike(document, alike);

    for (const same of groupBy(alike, kindOf).values()) {
      mesh.addPrimitive(same.length > 1 ? joinPrimitives(same) : same[0]);
    }
  }

  for (const node of nodes) node.setMesh(null);

  const joined = document.createNode(name).setMesh(mesh);

  owner.addChild(joined);
};

/** Take out a node that holds nothing and marks nothing, leaves first. */
const dropIdleNodes = (document, level) => {
  const nodes = document.getRoot().listNodes();
  const depthOf = (node) => {
    let depth = 0;

    for (let at = node.getParentNode(); at; at = at.getParentNode()) depth++;

    return depth;
  };

  for (const node of nodes.toSorted((left, right) => depthOf(right) - depthOf(left))) {
    if (isProtected(node, level) || node.getMesh() || !node.getParentNode()) continue;
    // A clip turns its node in this one's frame
    if (node.listChildren().some(isAnimated)) continue;

    const parent = node.getParentNode();
    const matrix = node.getMatrix();

    for (const child of node.listChildren()) {
      const local = multiply(matrix, child.getMatrix());

      parent.addChild(child);
      child.setMatrix(local);
    }

    node.dispose();
  }
};

/** Whether anything about it is not the same on its two sides. */
const isMirrored = (matrix) => {
  const scale = [1, 1, 1];

  MathUtils.decompose(matrix, [0, 0, 0], [0, 0, 0, 1], scale);

  return scale.some((value) => value < 0);
};

/**
 * Join every static mesh with the others its owner carries.
 * @param {import("@gltf-transform/core").Document} document
 * @param {number} level
 * @returns {string[]} The nodes left out for their scale, a module's mistake
 */
export const joinStatic = (document, level) => {
  const odd = [];
  const loose = document
    .getRoot()
    .listNodes()
    .filter((node) => node.getMesh() && !isProtected(node, level) && ownerOf(node, level));
  const groups = groupBy(loose, (node) => ownerOf(node, level));

  for (const [owner, nodes] of groups) {
    for (const node of nodes) {
      if (isMirrored(relativeTo(node, owner))) odd.push(node.getName());
    }

    for (const parts of groupBy(nodes, partOf).values()) {
      joinNodes(document, parts, owner);
    }
  }

  dropIdleNodes(document, level);

  return odd;
};
