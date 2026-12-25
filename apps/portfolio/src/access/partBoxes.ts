import { Box3, Matrix4, type Mesh, type Object3D, Vector3 } from "three";
import { meshesOf } from "@/scene/meshesOf";

const CORNERS = 3;

const point = new Vector3();
const middle = new Vector3();
const triangle = new Box3();
const toRoot = new Matrix4();
const meshToRoot = new Matrix4();

/** Adds each triangle of a mesh to the box of the square it is over. */
const addMesh = (
  { geometry, matrixWorld }: Mesh,
  boxes: Map<string, Box3>,
  cellMeters: number,
): void => {
  const { index } = geometry;
  const position = geometry.attributes.position!;
  const count = index?.count ?? position.count;

  meshToRoot.multiplyMatrices(toRoot, matrixWorld);

  for (let first = 0; first < count; first += CORNERS) {
    triangle.makeEmpty();
    for (let i = first; i < first + CORNERS; i += 1) {
      point.fromBufferAttribute(position, index ? index.getX(i) : i);
      triangle.expandByPoint(point.applyMatrix4(meshToRoot));
    }
    triangle.getCenter(middle);

    const key = `${Math.floor(middle.x / cellMeters)} ${Math.floor(middle.z / cellMeters)}`;
    const box = boxes.get(key);

    if (box) box.union(triangle);
    else boxes.set(key, triangle.clone());
  }
};

/**
 * A model as a few boxes, in its own frame: one for each square of the ground
 * it is over. It is found by a pointer, and outlined, without its triangles
 * being read again.
 * @param isPart Which of its meshes count
 */
export const boxesOf = (
  root: Object3D,
  cellMeters: number,
  isPart: (mesh: Mesh) => boolean = () => true,
): Box3[] => {
  const boxes = new Map<string, Box3>();

  root.updateWorldMatrix(true, true);
  toRoot.copy(root.matrixWorld).invert();
  for (const mesh of meshesOf(root)) {
    if (isPart(mesh)) addMesh(mesh, boxes, cellMeters);
  }

  return [...boxes.values()];
};

/** As many ways as the points of an outline are looked for. */
const WAYS = 64;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Ways spread evenly round a point, by a spiral from pole to pole. */
const ways = Array.from({ length: WAYS }, (_none, index) => {
  const y = 1 - ((index + 0.5) / WAYS) * 2;
  const around = Math.sqrt(1 - y * y);
  const angle = index * GOLDEN_ANGLE;

  return new Vector3(Math.cos(angle) * around, y, Math.sin(angle) * around);
});

/**
 * The points of a model that stand out the furthest, in its own frame: where
 * they are in the window, all of it is, near enough.
 */
export const furthestPoints = (
  root: Object3D,
  isPart: (mesh: Mesh) => boolean = () => true,
): Vector3[] => {
  const furthest = ways.map(() => ({ reach: -Infinity, at: new Vector3() }));

  root.updateWorldMatrix(true, true);
  toRoot.copy(root.matrixWorld).invert();

  for (const mesh of meshesOf(root)) {
    if (!isPart(mesh)) continue;

    const position = mesh.geometry.attributes.position!;

    meshToRoot.multiplyMatrices(toRoot, mesh.matrixWorld);
    for (let i = 0; i < position.count; i += 1) {
      point.fromBufferAttribute(position, i).applyMatrix4(meshToRoot);

      for (let way = 0; way < WAYS; way += 1) {
        const reach = point.dot(ways[way]!);
        const best = furthest[way]!;

        if (reach <= best.reach) continue;

        best.reach = reach;
        best.at.copy(point);
      }
    }
  }

  return furthest.map(({ at }) => at);
};
