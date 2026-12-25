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
import { ENGINE_SIDES, type EngineSide } from "../engines";
import type { EngineLight } from "./flameLight";

const ASIDE_METERS = 0.75;
const HEIGHT_METERS = 0.05;
const EXIT_METERS = 7.21;
const ROOT_RADIUS_METERS = 0.3;
const TIP_RADIUS_METERS = 0.12;

type Flame = {
  mesh: Mesh;
  material: MeshBasicNodeMaterial;
  color: { value: Vector3 };
};

/**
 * The flames as the floor shows them: a glow in the shape of each. The floor
 * blurs what it reflects, and could not tell them from the marched ones.
 */
export class ReflectedFlames {
  readonly group = new Group();

  protected readonly _flames: Readonly<Record<EngineSide, Flame>>;
  protected readonly _geometry = new CylinderGeometry(
    TIP_RADIUS_METERS,
    ROOT_RADIUS_METERS,
    1,
    16,
    1,
    true,
  );

  constructor() {
    // From its root on, down the jet's axis
    this._geometry.translate(0, 0.5, 0).rotateX(Math.PI / 2);
    this._flames = { left: this._createFlame(-1), right: this._createFlame(1) };

    showOnlyReflected(this.group);
    this.group.visible = false;
  }

  /** @hot */
  shine(lights: Readonly<Record<EngineSide, EngineLight>>): void {
    let isAnyLit = false;

    for (const side of ENGINE_SIDES) {
      const { mesh, color } = this._flames[side];
      const light = lights[side];

      color.value.copy(light.color);
      mesh.scale.z = light.meters;
      mesh.visible = light.color.lengthSq() > 0;
      isAnyLit ||= mesh.visible;
    }
    this.group.visible = isAnyLit;
  }

  dispose(): void {
    this._geometry.dispose();
    for (const side of ENGINE_SIDES) this._flames[side].material.dispose();
  }

  protected _createFlame(aside: 1 | -1): Flame {
    const color = uniform(new Vector3());
    const facing = normalView.dot(positionViewDirection).saturate();
    const material = new MeshBasicNodeMaterial();

    material.colorNode = color
      // From the desk they are seen nearly end on
      .mul(facing.mul(0.6).add(0.4))
      .mul(uv().y.oneMinus().pow(1.5));
    material.transparent = true;
    material.depthWrite = false;
    material.blending = AdditiveBlending;

    const mesh = new Mesh(this._geometry, material);

    mesh.position.set(aside * ASIDE_METERS, HEIGHT_METERS, EXIT_METERS);
    this.group.add(mesh);

    return { mesh, material, color };
  }
}
