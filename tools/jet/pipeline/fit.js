// A level over its triangles is brought under them, the least visible first: the
// same error everywhere, whatever the part, so a flat skin gives before a hinge

import { compactPrimitive, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

const NORMAL_WEIGHT = 0.3;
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

const simplified = (primitive, errorMeters) => {
  const indices = new Uint32Array(primitive.getIndices().getArray());
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(
    indices,
    primitive.getAttribute("POSITION").getArray(),
    3,
    primitive.getAttribute("NORMAL").getArray(),
    3,
    // In metres of error a unit of normal is worth
    [NORMAL_WEIGHT, NORMAL_WEIGHT, NORMAL_WEIGHT].map((weight) => weight * errorMeters),
    null,
    0,
    errorMeters,
    // The edges are where two materials or two parts meet
    ["LockBorder", "ErrorAbsolute"],
  );

  return kept;
};

const countAt = (primitives, errorMeters) => {
  const lengths = new Map();

  return primitives.reduce((sum, primitive) => {
    if (!lengths.has(primitive)) {
      lengths.set(primitive, simplified(primitive, errorMeters).length / 3);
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
  let low = 0;
  let high = LARGEST_ERROR_METERS;

  for (let step = 0; step < SEARCH_STEPS; step++) {
    const middle = low === 0 ? high / 8 : Math.sqrt(low * high);

    if (countAt(primitives, middle) > most) low = middle;
    else high = middle;
  }

  for (const primitive of new Set(primitives)) {
    const indices = simplified(primitive, high);

    if (indices.length === 0) continue;

    primitive.setIndices(document.createAccessor().setType("SCALAR").setArray(indices));
    compactPrimitive(primitive);
  }

  return { from, to: countTriangles(document), errorMeters: high };
};
