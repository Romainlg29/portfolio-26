import {
  AdditiveBlending,
  CylinderGeometry,
  Group,
  Mesh,
  Vector3,
} from "three";
import { normalView, positionViewDirection, uniform, uv } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { showOnlyReflected } from "@/hangar";

const ASIDE_METERS = 0.75;
const HEIGHT_METERS = 0.05;
const EXIT_METERS = 7.21;
const ROOT_RADIUS_METERS = 0.3;
const TIP_RADIUS_METERS = 0.12;

/**
 * The flames as the floor shows them: a glow in the shape of each. The floor
 * blurs what it reflects, and could not tell them from the marched ones.
 */
export class ReflectedFlames {
  readonly group = new Group();

  protected readonly _color = uniform(new Vector3());
  protected readonly _material = new MeshBasicNodeMaterial();
  protected readonly _geometry = new CylinderGeometry(
    TIP_RADIUS_METERS,
    ROOT_RADIUS_METERS,
    1,
    16,
    1,
    true,
  );

  constructor() {
    const facing = normalView.dot(positionViewDirection).saturate();

    this._material.colorNode = this._color
      // From the desk they are seen nearly end on
      .mul(facing.mul(0.6).add(0.4))
      .mul(uv().y.oneMinus().pow(1.5));
    this._material.transparent = true;
    this._material.depthWrite = false;
    this._material.blending = AdditiveBlending;
    // From its root on, down the jet's axis
    this._geometry.translate(0, 0.5, 0).rotateX(Math.PI / 2);

    for (const side of [-1, 1]) {
      const flame = new Mesh(this._geometry, this._material);

      flame.position.set(side * ASIDE_METERS, HEIGHT_METERS, EXIT_METERS);
      this.group.add(flame);
    }

    showOnlyReflected(this.group);
    this.group.visible = false;
  }

  /** @hot */
  shine(color: Vector3, metersLong: number): void {
    this._color.value.copy(color);
    for (const flame of this.group.children) flame.scale.z = metersLong;
    this.group.visible = color.x > 0;
  }

  dispose(): void {
    this._geometry.dispose();
    this._material.dispose();
  }
}
