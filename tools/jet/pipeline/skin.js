// The outside's shape and shading, taken from the finest level: what Blender
// made of a coarser one is right to a few millimetres and shaded by faces too
// large, which shows as dents in every reflection

import { compactPrimitive, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

const SKIN_MATERIAL = "Airframe_RAM_Grey";
const SKIN_PARTS = /^(AIRFRAME_(Skin|Radome)|CANOPY_Frame|CS_)/;
/**
 * What a whole step of each is worth in metres of error. A normal that is off by
 * a tenth shows as much as a skin that is off by two centimetres.
 */
const CARRIED = [
  { name: "NORMAL", size: 3, meters: 0.2 },
  { name: "TEXCOORD_0", size: 2, meters: 3 },
  { name: "COLOR_0", size: 3, meters: 0.02 },
];
/** Rounded so that points which differ by nothing seen are one, in steps a unit. */
const STEPS = { POSITION: 20_000, NORMAL: 250, TEXCOORD_0: 16_384, COLOR_0: 64 };
/** Of a part's triangles, as `check/geometry.js` has it with some to spare. */
const MOST_TURNED = 0.01;
/** Places are written in steps of half a millimetre at most. */
const THINNEST_METERS = 1e-4;
/** One of few faces shows; the skin's own seams are full of slivers. */
const SMALL_TRIANGLES = 300;
const SEARCH_STEPS = 11;
const ERRORS_METERS = { least: 1e-5, most: 0.03 };

const isSkin = (primitive) => primitive.getMaterial()?.getName() === SKIN_MATERIAL;

const listSkin = (document) =>
  new Map(
    document
      .getRoot()
      .listNodes()
      .filter((node) => node.getMesh() && SKIN_PARTS.test(node.getName()))
      .map((node) => [node.getName(), node.getMesh().listPrimitives().find(isSkin)])
      .filter(([, primitive]) => primitive),
  );

const roundPoints = (primitive) => {
  for (const [name, steps] of Object.entries(STEPS)) {
    const accessor = primitive.getAttribute(name);
    const element = [];

    for (let index = 0; index < accessor.getCount(); index++) {
      accessor.getElement(index, element);
      accessor.setElement(index, element.map((value) => Math.round(value * steps) / steps));
    }
  }
};

const readCarried = (primitive) => {
  const stride = CARRIED.reduce((sum, { size }) => sum + size, 0);
  const count = primitive.getAttribute("POSITION").getCount();
  const values = new Float32Array(count * stride);
  let offset = 0;

  for (const { name, size } of CARRIED) {
    const accessor = primitive.getAttribute(name);

    for (let index = 0, element = []; index < count; index++) {
      accessor.getElement(index, element);
      for (let axis = 0; axis < size; axis++) values[index * stride + offset + axis] = element[axis];
    }
    offset += size;
  }

  return { values, stride, weights: CARRIED.flatMap(({ size, meters }) => Array(size).fill(meters)) };
};

const reduced = ({ primitive, carried }, errorMeters) =>
  MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(primitive.getIndices().getArray()),
    primitive.getAttribute("POSITION").getArray(),
    3,
    carried.values,
    carried.stride,
    carried.weights,
    null,
    0,
    errorMeters,
    // A bolt's head too small to be seen goes whole
    ["ErrorAbsolute", "Prune"],
  )[0];

const cornersOf = (accessor, index) => [0, 1, 2].map((corner) => accessor.getElement(index[corner], []));

/** Whether a triangle faces away from its normals, or is so thin that it may once written. */
const isTurned = (primitive, index) => {
  const [first, second, third] = cornersOf(primitive.getAttribute("POSITION"), index);
  const normals = cornersOf(primitive.getAttribute("NORMAL"), index);
  const across = second.map((value, axis) => value - first[axis]);
  const along = third.map((value, axis) => value - first[axis]);
  const face = [0, 1, 2].map(
    (axis) =>
      across[(axis + 1) % 3] * along[(axis + 2) % 3] - across[(axis + 2) % 3] * along[(axis + 1) % 3],
  );
  const heightMeters = Math.hypot(...face) / Math.max(Math.hypot(...across), Math.hypot(...along));

  return (
    heightMeters < THINNEST_METERS ||
    normals.some((normal) => normal.reduce((dot, value, axis) => dot + value * face[axis], 0) < 0)
  );
};

/** Reduced as far as the error lets it, or a small part less, not to turn a face. */
const reducedUnturned = (skin, errorMeters) => {
  let indices = reduced(skin, errorMeters);

  if (indices.length / 3 > SMALL_TRIANGLES) return indices;

  for (let error = errorMeters / 2; error > ERRORS_METERS.least; error /= 2) {
    const turned = indices.reduce(
      (sum, _index, at) =>
        at % 3 === 0 && isTurned(skin.primitive, indices.subarray(at, at + 3)) ? sum + 1 : sum,
      0,
    );

    if (turned / (indices.length / 3) <= MOST_TURNED) break;

    indices = reduced(skin, error);
  }

  return indices;
};

/** The error at which they all fit, the same everywhere: a flat panel gives first. */
const fittingError = (skins, triangles) => {
  let { least, most } = ERRORS_METERS;

  for (let step = 0; step < SEARCH_STEPS; step++) {
    const middle = Math.sqrt(least * most);
    const count = skins.reduce((sum, skin) => sum + reduced(skin, middle).length / 3, 0);

    if (count > triangles) least = middle;
    else most = middle;
  }

  return most;
};

/**
 * Gives a level the finest one's skin, reduced for it.
 * @param {import("@gltf-transform/core").Document} document
 * @param {import("@gltf-transform/core").Document} finest
 * @param {number} triangles The most its skin may have
 * @returns {Promise<{ triangles: number, errorMeters: number }>}
 */
export const takeSkin = async (document, finest, triangles) => {
  await MeshoptSimplifier.ready;

  const wanted = listSkin(document);
  const fine = listSkin(finest);

  for (const primitive of fine.values()) roundPoints(primitive);
  await finest.transform(weld());

  const skins = [...wanted.keys()]
    .filter((name) => fine.has(name))
    .map((name) => ({ name, primitive: fine.get(name), carried: readCarried(fine.get(name)) }));
  const errorMeters = fittingError(skins, triangles);
  let count = 0;

  for (const skin of skins) {
    const { name, primitive } = skin;
    const indices = reducedUnturned(skin, errorMeters);
    const target = wanted.get(name);

    count += indices.length / 3;
    primitive.setIndices(finest.createAccessor().setType("SCALAR").setArray(indices));
    compactPrimitive(primitive);

    const copy = (accessor) =>
      document
        .createAccessor()
        .setType(accessor.getType())
        .setNormalized(accessor.getNormalized())
        .setArray(accessor.getArray().slice());

    for (const semantic of target.listSemantics()) {
      const accessor = primitive.getAttribute(semantic);

      target.setAttribute(semantic, accessor && copy(accessor));
    }
    target.setIndices(copy(primitive.getIndices()));
  }

  return { triangles: count, errorMeters };
};
