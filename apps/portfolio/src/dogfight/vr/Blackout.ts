import {
  Color,
  Mesh,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
} from "three";
import { smoothstep, uniform, uv } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { hangBefore, ORDER, OVER_ALL } from "@/headset/overlay";

const METERS = 10;
/** Of its distance: past the edges of any headset's sight. */
const WIDTH_SHARE = 5;
const LEAST_LOSS = 0.02;
const DARK = new Color(0.001, 0.001, 0.002);
const RED = new Color(0.1, 0.004, 0.002);

/** What a hard turn does to the eyes: the sight goes from its edges. */
export class Blackout extends Mesh<PlaneGeometry, MeshBasicNodeMaterial> {
  protected readonly _loss = uniform(0);
  protected readonly _color = uniform(new Color());

  constructor() {
    const material = new MeshBasicNodeMaterial(OVER_ALL);

    super(
      new PlaneGeometry(METERS * WIDTH_SHARE, METERS * WIDTH_SHARE),
      material,
    );

    const { _loss: loss } = this;
    // As a tangent: 1 is 45 degrees from the middle
    const aside = uv().sub(0.5).length().mul(WIDTH_SHARE);
    const inner = loss.oneMinus().mul(1.1);
    const edge = smoothstep(inner, inner.add(0.7), aside);

    material.colorNode = this._color;
    material.opacityNode = edge
      .mul(loss.mul(1.6).min(1))
      .max(loss.mul(loss).mul(0.6))
      // Who has fainted sees nothing
      .max(smoothstep(0.85, 1, loss));
    this.renderOrder = ORDER.blackout;
    this.frustumCulled = false;
    this.visible = false;
  }

  /**
   * @param loss From -1, all red, to 1, all dark
   * @hot
   */
  follow(camera: PerspectiveCamera, inside: Object3D, loss: number): void {
    this.visible = Math.abs(loss) > LEAST_LOSS;
    if (!this.visible) return;

    hangBefore(this, camera, inside, METERS);
    this._loss.value = Math.abs(loss);
    this._color.value.copy(loss < 0 ? RED : DARK);
  }

  override dispose(): void {
    this.material.dispose();
    this.geometry.dispose();
  }
}
