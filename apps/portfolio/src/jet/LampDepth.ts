import type { VolumePass } from "@aeronautic/core";
import {
  DepthTexture,
  DoubleSide,
  NearestFilter,
  PerspectiveCamera,
  RenderTarget,
  type Scene,
  Vector2,
} from "three";
import { texture, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial, type WebGPURenderer } from "three/webgpu";
import { REFLECTION_LAYER, SCREEN_LAYER } from "@/hangar";

/** Of the canvas: a lamp is hidden or not, and needs no finer edge. */
const SCALE = 0.5;

const size = new Vector2();

/**
 * How far off each thing on the screen is, for the lamps to be hidden by it.
 * Left to itself a lamp reads that from the picture being drawn: all of its
 * samples are then written out and read back in the middle of each frame,
 * a gigabyte on a large screen. This is drawn small, with the reflection's
 * lighter models, and only when the reflection is.
 */
export class LampDepth {
  protected readonly _target = new RenderTarget(1, 1, {
    depthTexture: new DepthTexture(1, 1),
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  protected readonly _camera = new PerspectiveCamera();
  protected readonly _material = new MeshBasicNodeMaterial();
  protected _drawnWith = -1;

  constructor() {
    this._camera.matrixAutoUpdate = false;
    this._camera.matrixWorldAutoUpdate = false;
    this._camera.layers.set(REFLECTION_LAYER);
    this._camera.layers.enable(SCREEN_LAYER);
    this._material.colorNode = vec3(0);
    this._material.side = DoubleSide;
  }

  /** Where aeronautic's lights are drawn, and what hides them there. */
  passIn(scene: Scene): VolumePass {
    const depth = texture(this._target.depthTexture!);

    return { scene, backdrop: { depth } } as unknown as VolumePass;
  }

  /**
   * Draws it, if the reflection was drawn since.
   * @param reflectionCount How many times the reflection has been
   * @hot
   */
  update(
    renderer: WebGPURenderer,
    scene: Scene,
    camera: PerspectiveCamera,
    reflectionCount: number,
  ): void {
    if (this._drawnWith === reflectionCount) return;

    this._drawnWith = reflectionCount;
    this.draw(renderer, scene, camera);
  }

  /** @hot */
  draw(
    renderer: WebGPURenderer,
    scene: Scene,
    camera: PerspectiveCamera,
  ): void {
    const { transparent } = renderer;
    const { overrideMaterial } = scene;

    this._aim(camera);
    this._resize(renderer);
    // Glass and the air's glow hide nothing
    renderer.transparent = false;
    scene.overrideMaterial = this._material;
    renderer.setRenderTarget(this._target);
    renderer.render(scene, this._camera);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = overrideMaterial;
    renderer.transparent = transparent;
  }

  dispose(): void {
    this._target.dispose();
    this._material.dispose();
  }

  /** @hot */
  protected _aim(camera: PerspectiveCamera): void {
    const own = this._camera;

    own.coordinateSystem = camera.coordinateSystem;
    own.matrixWorld.copy(camera.matrixWorld);
    own.matrixWorldInverse.copy(camera.matrixWorldInverse);
    own.projectionMatrix.copy(camera.projectionMatrix);
    own.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  }

  /** @hot */
  protected _resize(renderer: WebGPURenderer): void {
    renderer.getDrawingBufferSize(size);

    const width = Math.max(1, Math.round(size.x * SCALE));
    const height = Math.max(1, Math.round(size.y * SCALE));

    if (width !== this._target.width || height !== this._target.height) {
      this._target.setSize(width, height);
    }
  }
}
