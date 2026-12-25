// The numbers in the vertices: all there, of unit length, and wound the way
// their normals say

import { isShown, meshesUnder, nameOf } from "./model.js";

const SHORTEST_NORMAL = 0.5;

/** Of a mesh's triangles, wound against their own normals. */
const MOST_TURNED = 0.02;

const isFiniteList = (array) => {
  for (let index = 0; index < array.length; index++) {
    if (!Number.isFinite(array[index])) return false;
  }

  return true;
};

const countShortNormals = (THREE, normals) => {
  const normal = new THREE.Vector3();
  let count = 0;

  for (let index = 0; index < normals.count; index++) {
    if (!(normal.fromBufferAttribute(normals, index).length() > SHORTEST_NORMAL)) count++;
  }

  return count;
};

const readTriangles = (THREE, { index, attributes }) => {
  const [a, b, c, normal, sum] = Array.from({ length: 5 }, () => new THREE.Vector3());
  const count = (index?.count ?? attributes.position.count) / 3;
  let turned = 0;
  let empty = 0;

  for (let triangle = 0; triangle < count; triangle++) {
    const corners = [0, 1, 2].map((corner) =>
      index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner,
    );

    a.fromBufferAttribute(attributes.position, corners[0]);
    b.fromBufferAttribute(attributes.position, corners[1]).sub(a);
    c.fromBufferAttribute(attributes.position, corners[2]).sub(a);
    b.cross(c);

    if (b.lengthSq() === 0) {
      empty++;
      continue;
    }

    sum.set(0, 0, 0);
    for (const corner of corners) sum.add(normal.fromBufferAttribute(attributes.normal, corner));
    if (b.dot(sum) < 0) turned++;
  }

  return { count, turned, empty };
};

const checkMesh = ({ THREE }, mesh) => {
  const { geometry } = mesh;
  const name = `${nameOf(mesh)} (${mesh.material.name})`;
  const broken = Object.entries(geometry.attributes)
    .filter(([, attribute]) => !isFiniteList(attribute.array ?? attribute.data.array))
    .map(([key]) => `${name}: not a number in its ${key}`);

  if (!mesh.matrixWorld.elements.every(Number.isFinite)) broken.push(`${name}: not a number in its place`);
  if (!geometry.attributes.normal) return [...broken, `${name}: has no normals`];

  const short = countShortNormals(THREE, geometry.attributes.normal);

  if (short > 0) broken.push(`${name}: ${short} normals of no length`);

  const { count, turned, empty } = readTriangles(THREE, geometry);

  if (turned / count > MOST_TURNED) {
    broken.push(`${name}: ${turned} of ${count} triangles wound against their normals`);
  }

  // A few are the exporter's, triangulating; more is a part folded flat
  if (empty / count > 0.05) broken.push(`${name}: ${empty} of ${count} triangles with no area`);

  return broken;
};

/**
 * @param {object} libraries
 * @param {import("./model.js").Model} model
 */
export const checkGeometry = (libraries, model) => {
  const meshes = meshesUnder(model.scene);
  const at = new libraries.THREE.Vector3();
  const problems = meshes.flatMap((mesh) => checkMesh(libraries, mesh));

  // Two parts that touch are each rounded to their own mesh's grid
  const widest = Math.max(
    ...meshes.filter(isShown).map((mesh) => {
      const { position } = mesh.geometry.attributes;

      if (position.array instanceof Float32Array) return 0;

      const most = position.array instanceof Int8Array ? 127 : 32767;

      return at.setFromMatrixScale(mesh.matrixWorld).x / (position.normalized ? most : 1);
    }),
  );
  const crackMillimeters = widest * Math.sqrt(3) * 1000;

  if (crackMillimeters > (model.level < 3 ? 0.6 : 3)) {
    problems.push(`quantisation may open a ${crackMillimeters.toFixed(2)} mm crack between parts`);
  }

  return { problems, summary: `${meshes.length} meshes, seams within ${crackMillimeters.toFixed(2)} mm` };
};

const describe = (box) =>
  ["x", "y", "z"].map((axis) => `${box.min[axis].toFixed(2)}…${box.max[axis].toFixed(2)}`).join(" ");

/** The outside, gear up: what every level has. */
export const outsideOf = ({ THREE }, model, isPart) => {
  const box = new THREE.Box3();

  for (const mesh of meshesUnder(model.scene)) {
    if (isPart(mesh)) box.expandByObject(mesh, true);
  }

  return box;
};

/**
 * Whether two levels fill the same box.
 * @param {import("three").Box3} finer
 * @param {import("three").Box3} coarser
 * @param {number} toleranceMeters
 */
export const compareBounds = (finer, coarser, toleranceMeters) => {
  const isSame = ["min", "max"].every((end) =>
    ["x", "y", "z"].every((axis) => Math.abs(finer[end][axis] - coarser[end][axis]) <= toleranceMeters),
  );

  return isSame ? [] : [`its box is ${describe(coarser)}, the level before's ${describe(finer)}`];
};
