import {
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import type { ShownFight } from "../combat/ShownFight";

/** More than two jets can launch before the first are spent. */
export const MOST_MISSILES = 12;
export const LENGTH_METERS = 3.2;
export const RADIUS_METERS = 0.1;

const NOSE = new Vector3(0, 0, -1);
const ONE = new Vector3(1, 1, 1);
const along = new Vector3();
const place = new Vector3();
const attitude = new Quaternion();
const matrix = new Matrix4();

/** The missiles in the air. Mostly it is their smoke that is seen. */
export class MissileBodies extends InstancedMesh<
  CylinderGeometry,
  MeshStandardMaterial
> {
  constructor() {
    const body = new CylinderGeometry(
      RADIUS_METERS * 0.3,
      RADIUS_METERS,
      LENGTH_METERS,
      10,
    );

    // Nose along -z, as the jets have it
    body.rotateX(-Math.PI / 2);
    super(
      body,
      new MeshStandardMaterial({ color: 0xc9ccce, roughness: 0.5 }),
      MOST_MISSILES,
    );
    this.count = 0;
    this.frustumCulled = false;
  }

  /** @hot */
  follow({ missiles, own }: ShownFight): void {
    let count = 0;

    for (const { follower } of missiles.values()) {
      if (count === MOST_MISSILES) break;

      along.copy(follower.velocity).normalize();
      attitude.setFromUnitVectors(NOSE, along);
      place.subVectors(follower.position, own.position);
      this.setMatrixAt(count, matrix.compose(place, attitude, ONE));
      count += 1;
    }

    this.count = count;
    this.instanceMatrix.needsUpdate = true;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();

    super.dispose();
  }
}
