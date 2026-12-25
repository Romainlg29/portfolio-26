// Parts that repeat (petals, wheels, buttons) share one mesh. Blender writes each
// with its own rounding, so they are compared to a tolerance

const TOLERANCE_METERS = 2e-5;
const TOLERANCE_UNITLESS = 2e-3;

const isClose = (left, right, tolerance) => {
  const first = left.getArray();
  const second = right.getArray();

  if (first.length !== second.length) return false;

  return first.every((value, index) => Math.abs(value - second[index]) <= tolerance);
};

const isSamePrimitive = (left, right) => {
  if (left.getMaterial() !== right.getMaterial()) return false;

  const semantics = left.listSemantics();

  if (semantics.join() !== right.listSemantics().join()) return false;
  if (!isClose(left.getIndices(), right.getIndices(), 0)) return false;

  return semantics.every((semantic) =>
    isClose(
      left.getAttribute(semantic),
      right.getAttribute(semantic),
      semantic === "POSITION" ? TOLERANCE_METERS : TOLERANCE_UNITLESS,
    ),
  );
};

const isSameMesh = (left, right) => {
  const first = left.listPrimitives();
  const second = right.listPrimitives();

  return (
    first.length === second.length &&
    first.every((primitive, index) => isSamePrimitive(primitive, second[index]))
  );
};

const sizeOf = (mesh) =>
  mesh
    .listPrimitives()
    .map((each) => `${each.getIndices().getCount()}:${each.getAttribute("POSITION").getCount()}`)
    .join();

/**
 * Give nodes whose meshes are the same one mesh.
 * @param {import("@gltf-transform/core").Document} document
 * @returns {number} How many meshes were taken out
 */
export const shareRepeats = (document) => {
  const kept = new Map();
  let taken = 0;

  for (const mesh of document.getRoot().listMeshes()) {
    const size = sizeOf(mesh);
    const alike = kept.get(size) ?? [];
    const same = alike.find((each) => isSameMesh(each, mesh));

    if (!same) {
      kept.set(size, [...alike, mesh]);
      continue;
    }

    for (const parent of mesh.listParents()) {
      if (parent.propertyType === "Node") parent.setMesh(same);
    }

    mesh.dispose();
    taken++;
  }

  return taken;
};
