import {
  type Box3,
  type Intersection,
  Matrix4,
  Object3D,
  Ray,
  type Raycaster,
  Vector3,
} from "three";

const toNode = new Matrix4();
const ray = new Ray();
const hit = new Vector3();

/**
 * Answers the pointer in place of a node with too many triangles to look
 * through at each move, by boxes round it. It is never drawn.
 */
export class BoxTarget extends Object3D {
  protected readonly _node: Object3D;
  protected readonly _findBoxes: () => readonly Box3[];

  /** @param findBoxes In the node's frame, asked for at each move */
  constructor(node: Object3D, findBoxes: () => readonly Box3[]) {
    super();
    this._node = node;
    this._findBoxes = findBoxes;
  }

  override raycast(raycaster: Raycaster, intersections: Intersection[]): void {
    let nearest: Intersection | null = null;

    toNode.copy(this._node.matrixWorld).invert();
    ray.copy(raycaster.ray).applyMatrix4(toNode);

    for (const box of this._findBoxes()) {
      if (!ray.intersectBox(box, hit)) continue;

      const point = hit.clone().applyMatrix4(this._node.matrixWorld);
      const distance = raycaster.ray.origin.distanceTo(point);

      if (distance < (nearest?.distance ?? raycaster.far)) {
        nearest = { distance, point, object: this };
      }
    }

    if (nearest) intersections.push(nearest);
  }
}
