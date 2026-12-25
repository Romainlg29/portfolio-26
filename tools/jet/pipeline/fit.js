// A level over its triangles is brought under them, the least visible first: the
// same error everywhere, whatever the part, so a flat skin gives before a hinge

import { compactPrimitive, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

const NORMAL_WEIGHT = 0.3;
// A flat skin may still bend the seams its texture draws, and hold a baked
// shade: 1 is this share of the texture, or this much light
const TEXTURE_WEIGHT = 1500;
const SHADE_WEIGHT = 8;
const CARRIED = [
  { name: "NORMAL", size: 3, weight: NORMAL_WEIGHT },
  { name: "TEXCOORD_0", size: 2, weight: TEXTURE_WEIGHT },
  { name: "COLOR_0", size: 3, weight: SHADE_WEIGHT },
];
const SEARCH_STEPS = 12;
const LARGEST_ERROR_METERS = 0.05;

const listPrimitives = (document) =>
  document
    .getRoot()
    .listNodes()
    .flatMap((node) => node.getMesh()?.listPrimitives() ?? []);

/** Triangles drawn: a mesh used twice counts twice. */
export const countTriangles = (document) =>
  listPrimitives(document).reduce((sum, each) => sum + each.getIndices().getCount() / 3, 0);

/** What each vertex carries besides its place, side by side, and the weights. */
const carriedBy = (primitive) => {
  const present = CARRIED.filter(({ name }) => primitive.getAttribute(name));
  const stride = present.reduce((sum, { size }) => sum + size, 0);
  const count = primitive.getAttribute("POSITION").getCount();
  const values = new Float32Array(count * stride);
  let offset = 0;

  for (const { name, size } of present) {
    const accessor = primitive.getAttribute(name);

    for (let index = 0, element = []; index < count; index++) {
      accessor.getElement(index, element);

      for (let axis = 0; axis < size; axis++) {
        values[index * stride + offset + axis] = element[axis];
      }
    }

    offset += size;
  }

  return { values, stride, weights: present.flatMap(({ size, weight }) => Array(size).fill(weight)) };
};

const simplified = (primitive, carried, errorMeters) => {
  const indices = new Uint32Array(primitive.getIndices().getArray());
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(
    indices,
    primitive.getAttribute("POSITION").getArray(),
    3,
    carried.values,
    carried.stride,
    // In metres of error a unit of each is worth
    carried.weights.map((weight) => weight * errorMeters),
    null,
    0,
    errorMeters,
    // The edges are where two materials or two parts meet
    ["LockBorder", "ErrorAbsolute"],
  );

  return kept;
};

const countAt = (primitives, carried, errorMeters) => {
  const lengths = new Map();

  return primitives.reduce((sum, primitive) => {
    if (!lengths.has(primitive)) {
      lengths.set(primitive, simplified(primitive, carried.get(primitive), errorMeters).length / 3);
    }

    return sum + lengths.get(primitive);
  }, 0);
};

/**
 * Bring a document under a number of triangles.
 * @param {import("@gltf-transform/core").Document} document
 * @param {number} most
 * @returns {Promise<{ from: number, to: number, errorMeters: number } | null>}
 *   What it took, or null when there was no need
 */
export const fitTriangles = async (document, most) => {
  const from = countTriangles(document);

  if (from <= most) return null;

  await MeshoptSimplifier.ready;
  await document.transform(weld());

  const primitives = listPrimitives(document);
  const carried = new Map(primitives.map((each) => [each, carriedBy(each)]));
  let low = 0;
  let high = LARGEST_ERROR_METERS;

  for (let step = 0; step < SEARCH_STEPS; step++) {
    const middle = low === 0 ? high / 8 : Math.sqrt(low * high);

    if (countAt(primitives, carried, middle) > most) low = middle;
    else high = middle;
  }

  for (const primitive of new Set(primitives)) {
    const indices = simplified(primitive, carried.get(primitive), high);

    if (indices.length === 0) continue;

    primitive.setIndices(document.createAccessor().setType("SCALAR").setArray(indices));
    compactPrimitive(primitive);
  }

  return { from, to: countTriangles(document), errorMeters: high };
};
