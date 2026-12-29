import {
  LinearSRGBColorSpace,
  MathUtils,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  RenderTarget,
  Scene,
} from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { Pass } from "@/scene/rehearse";
import { meshesOf } from "@/scene/meshesOf";
import type { Gaze } from "../scope";
import { EYE, ThermalMaterial } from "./ThermalMaterial";

const WIDTH_PIXELS = 384;

/** How warm things are, by the start of their names. The first that fits. */
const WARMTHS: readonly (readonly [string, number])[] = [
  ["LIGHT_Overhead", 345],
  ["LIGHT_Strips", 330],
  ["LIGHT_Desk", 318],
  ["LIGHT_Panel", 322],
  ["LIGHT_Work", 322],
  ["LIGHT_Indicators", 300],
  ["SCREEN_", 316],
  ["DESK_", 298],
  ["CABLE_Armoured", 312],
  ["CABLE_", 303],
  ["FLOOR_", 286.5],
  ["DOOR_", 284],
  ["HANGAR_", 285.5],
];

/** The air's glow is no thing, and is left out. */
const kelvinsOf = (name: string): number | null =>
  WARMTHS.find(([start]) => name.startsWith(start))?.[1] ?? null;

/** Its name, or its parent's when it is one finish of several. */
const warmthOf = (node: Object3D | null): number | null =>
  node === null ? null : (kelvinsOf(node.name) ?? warmthOf(node.parent));

/**
 * What the infrared camera on the nose sees: the hangar's own meshes, in a
 * scene of their own where each has a temperature and there is no light.
 */
export class ThermalView {
  readonly picture: RenderTarget;

  protected readonly _scene = new Scene();
  protected readonly _camera: PerspectiveCamera;
  protected readonly _materials = new Map<number, ThermalMaterial>();

  /** @param models The room, the desk and the cables, where they stand */
  constructor(models: readonly Object3D[], aspect: number) {
    this._camera = new PerspectiveCamera(60, aspect, 0.3, 80);
    this._camera.position.copy(EYE);
    this._camera.rotation.order = "YXZ";
    this.picture = new RenderTarget(
      WIDTH_PIXELS,
      Math.round(WIDTH_PIXELS / aspect),
      { colorSpace: LinearSRGBColorSpace, samples: 4 },
    );
    this._scene.matrixWorldAutoUpdate = false;
    for (const model of models) this._add(model);
  }

  /** What draws it, for its pipelines to be made ahead. */
  get pass(): Pass {
    return { scene: this._scene, camera: this._camera, target: this.picture };
  }

  protected _materialAt(kelvins: number): ThermalMaterial {
    const known = this._materials.get(kelvins);

    if (known) return known;

    const material = new ThermalMaterial(kelvins);

    this._materials.set(kelvins, material);

    return material;
  }

  protected _add(model: Object3D): void {
    model.updateWorldMatrix(true, true);
    for (const source of meshesOf(model)) {
      const kelvins = warmthOf(source);

      if (kelvins === null) continue;

      const mesh = new Mesh(source.geometry, this._materialAt(kelvins));

      mesh.matrixAutoUpdate = false;
      mesh.matrixWorldAutoUpdate = false;
      mesh.matrixWorld.copy(source.matrixWorld);
      this._scene.add(mesh);
    }
  }

  /** Takes the picture, looking somewhere. */
  take(renderer: WebGPURenderer, gaze: Gaze): void {
    const { bearingDegrees, elevationDegrees, fieldDegrees } = gaze;
    const across = Math.tan(MathUtils.degToRad(fieldDegrees) / 2);

    this._camera.rotation.set(
      MathUtils.degToRad(elevationDegrees),
      -MathUtils.degToRad(bearingDegrees),
      0,
    );
    this._camera.fov = MathUtils.radToDeg(
      Math.atan(across / this._camera.aspect) * 2,
    );
    this._camera.updateProjectionMatrix();
    this._camera.updateMatrixWorld();
    renderer.setRenderTarget(this.picture);
    renderer.render(this._scene, this._camera);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.picture.dispose();
    for (const material of this._materials.values()) material.dispose();
  }
}
