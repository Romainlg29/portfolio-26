import { type BufferGeometry, Group, InstancedMesh, type Matrix4 } from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import {
  createStoreMaterial,
  type ShapeName,
  type StoreShapes,
} from "./storeShapes";

type Shown = InstancedMesh<BufferGeometry, MeshStandardNodeMaterial>;

/** So many of each of some shapes, each kind in one draw. */
export class StoreBatch extends Group {
  protected readonly _meshes = new Map<ShapeName, Shown>();
  protected readonly _material = createStoreMaterial();

  /** @param most How many of each there may be; those left out are not drawn */
  constructor(shapes: StoreShapes, most: ReadonlyMap<ShapeName, number>) {
    super();
    for (const [name, shape] of shapes) {
      const count = most.get(name);

      if (count === undefined) continue;

      const mesh = new InstancedMesh(shape, this._material, count);

      mesh.name = name;
      mesh.count = 0;
      mesh.frustumCulled = false;
      this._meshes.set(name, mesh);
      this.add(mesh);
    }
  }

  /**
   * Takes all away, to put them anew.
   * @hot
   */
  empty(): void {
    for (const mesh of this._meshes.values()) mesh.count = 0;
  }

  /**
   * One more of a shape, or none if there are as many as there may be.
   * @hot
   */
  put(name: ShapeName, place: Matrix4): void {
    const mesh = this._meshes.get(name);

    if (!mesh || mesh.count >= mesh.instanceMatrix.count) return;

    mesh.setMatrixAt(mesh.count, place);
    mesh.count += 1;
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** The shapes are everybody's, and stay. */
  override dispose(): void {
    for (const mesh of this._meshes.values()) mesh.dispose();
    this._material.dispose();
  }
}
