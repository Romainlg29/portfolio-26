import type { BufferGeometry, Vector3 } from "three";

/** Vertices in the same cell of this grid are one point. */
const CELLS_PER_METER = 30_000;
/** Three cells' numbers fit in one whole number: a metre or two each way. */
const CELLS = 2 ** 17;

const cellOf = (meters: number): number =>
  Math.round(meters * CELLS_PER_METER) + CELLS / 2;

/** Each vertex's root in a forest, shortened as it is climbed. */
const rootOf = (parents: Uint32Array, vertex: number): number => {
  let root = vertex;

  while (parents[root] !== root) {
    parents[root] = parents[parents[root]!]!;
    root = parents[root]!;
  }

  return root;
};

/** Joins the vertices that share a place, whose normals or charts differ. */
const weld = (geometry: BufferGeometry): Uint32Array => {
  const position = geometry.getAttribute("position");
  const parents = Uint32Array.from(
    { length: position.count },
    (_value, i) => i,
  );
  const firsts = new Map<number, number>();

  for (let i = 0; i < position.count; i += 1) {
    const place =
      (cellOf(position.getX(i)) * CELLS + cellOf(position.getY(i))) * CELLS +
      cellOf(position.getZ(i));
    const first = firsts.get(place);

    if (first === undefined) firsts.set(place, i);
    else parents[i] = first;
  }

  return parents;
};

const nearestTo = (geometry: BufferGeometry, place: Vector3): number => {
  const position = geometry.getAttribute("position");
  let nearest = 0;
  let shortest = Infinity;

  for (let i = 0; i < position.count; i += 1) {
    const distance = Math.hypot(
      position.getX(i) - place.x,
      position.getY(i) - place.y,
      position.getZ(i) - place.z,
    );

    if (distance < shortest) {
      shortest = distance;
      nearest = i;
    }
  }

  return nearest;
};

/**
 * The vertices of the piece of a mesh nearest a place: all that its triangles
 * reach from there. For what was joined to its surroundings at the export.
 */
export const findPieceNear = (
  geometry: BufferGeometry,
  place: Vector3,
): number[] => {
  const parents = weld(geometry);
  const index = geometry.index!;

  for (let i = 0; i < index.count; i += 3) {
    const root = rootOf(parents, index.getX(i));

    parents[rootOf(parents, index.getX(i + 1))] = root;
    parents[rootOf(parents, index.getX(i + 2))] = root;
  }

  const wanted = rootOf(parents, nearestTo(geometry, place));

  return Array.from(parents.keys()).filter(
    (vertex) => rootOf(parents, vertex) === wanted,
  );
};
