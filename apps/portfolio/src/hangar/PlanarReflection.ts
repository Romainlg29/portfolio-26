import {
  HalfFloatType,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  type Object3D,
  PerspectiveCamera,
  RenderTarget,
  type Scene,
  type Texture,
  Vector2,
  Vector3,
} from "three";
import type { WebGPURenderer } from "three/webgpu";
import { pictureSizeOf } from "@/headset/pictureSize";
import type { Pass } from "@/scene/rehearse";
import { REFLECTION_LAYER } from "./layout";

/**
 * How many windows high it is, from the window's top down: a lamp's streak
 * comes in from below the window, where the lamp itself is reflected.
 */
export const REFLECTION_HEIGHT = 1.5;

/** The part of three's WebGL backend that its renderer keeps to itself. */
type MipmapBackend = {
  isWebGLBackend?: boolean;
  get: (texture: Texture) => { textureGPU?: WebGLTexture };
  generateMipmaps: (texture: Texture) => void;
};

const size = new Vector2();
const target = new Vector3();
const forward = new Vector3();

const mirror = (point: Vector3, heightMeters: number): Vector3 =>
  point.setY(2 * heightMeters - point.y);

/**
 * What a flat floor reflects: the scene seen from under it, drawn small and
 * with its own lighter models, and only when something in it has moved.
 * Its mipmaps are the blur a rough floor needs.
 */
export class PlanarReflection {
  readonly target: RenderTarget;
  /** How many times it has been drawn */
  drawCount = 0;
  /** How far down it was looked at, 0 being level and 1 straight down */
  steepness = 0;

  protected readonly _camera = new PerspectiveCamera();
  protected readonly _heightMeters: number;
  protected readonly _scale: number;
  protected readonly _seenFrom = new Matrix4();
  protected readonly _seenThrough = new Matrix4();
  protected _isStale = true;

  /**
   * @param heightMeters The floor's height
   * @param scale Its size, as a share of the canvas
   */
  constructor(heightMeters: number, scale: number) {
    this._heightMeters = heightMeters;
    this._scale = scale;
    this._camera.layers.set(REFLECTION_LAYER);
    this._camera.matrixAutoUpdate = false;
    this.target = new RenderTarget(1, 1, {
      type: HalfFloatType,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      // The lamps are a texel wide at this size, and would be stairs
      samples: 4,
      // Only the smoothed colours are read, so a phone's chip can keep the rest
      storeMultisampledColorBuffer: false,
      storeMultisampledDepthBuffer: false,
      // As the canvas's own: a pipeline is then made once for both, where one
      // for each took the other's place at every frame
      colorSpace: LinearSRGBColorSpace,
    });
  }

  /** The pass that draws it, for its pipelines to be made ahead. */
  passOf(scene: Object3D): Pass {
    return { scene, camera: this._camera, target: this.target };
  }

  /** Says something it shows has moved. */
  touch(): void {
    this._isStale = true;
  }

  /**
   * Draws it if the camera or what it shows has moved.
   * @returns Whether it was drawn
   * @hot
   */
  update(
    renderer: WebGPURenderer,
    scene: Scene,
    camera: PerspectiveCamera,
  ): boolean {
    camera.updateMatrixWorld();

    if (
      !this._isStale &&
      this._seenFrom.equals(camera.matrixWorld) &&
      this._seenThrough.equals(camera.projectionMatrix)
    ) {
      return false;
    }

    this._isStale = false;
    this._seenFrom.copy(camera.matrixWorld);
    this._seenThrough.copy(camera.projectionMatrix);
    this._aim(camera);
    this._resize(renderer);

    renderer.setRenderTarget(this.target);
    renderer.render(scene, this._camera);
    renderer.setRenderTarget(null);
    this._blurAgain(renderer);
    this.drawCount += 1;

    return true;
  }

  dispose(): void {
    this.target.dispose();
  }

  /**
   * On WebGL three 0.187 makes the mipmaps of a target before it resolves its
   * samples: they are the last picture's, which a cut leaves in the floor.
   * @hot
   */
  protected _blurAgain({ backend }: WebGPURenderer): void {
    const webgl = backend as unknown as MipmapBackend | undefined;

    // Not on the card yet, when nothing was drawn in it
    if (
      webgl?.isWebGLBackend === true &&
      webgl.get(this.target.texture).textureGPU !== undefined
    ) {
      webgl.generateMipmaps(this.target.texture);
    }
  }

  /**
   * Puts the camera under the floor, upside down.
   * @hot
   */
  protected _aim(camera: PerspectiveCamera): void {
    const mirrored = this._camera;

    camera.getWorldDirection(forward);
    this.steepness = Math.max(0, -forward.y);
    target.copy(camera.position).add(forward);
    mirrored.position.copy(camera.position);
    mirror(mirrored.position, this._heightMeters);
    mirror(target, this._heightMeters);
    mirrored.up.setFromMatrixColumn(camera.matrixWorld, 1);
    mirrored.up.y *= -1;
    // It looks from where its matrix says it is, not from its position
    mirrored.updateMatrix();
    mirrored.lookAt(target);
    mirrored.updateMatrix();
    mirrored.updateMatrixWorld(true);
    mirrored.coordinateSystem = camera.coordinateSystem;
    mirrored.projectionMatrix.copy(camera.projectionMatrix);
    this._lookLower(mirrored.projectionMatrix);
    mirrored.projectionMatrixInverse.copy(mirrored.projectionMatrix).invert();
  }

  /**
   * Makes room under the window, whose top stays where it is.
   * @hot
   */
  protected _lookLower({ elements }: Matrix4): void {
    const share = 1 / REFLECTION_HEIGHT;

    for (let column = 0; column < 16; column += 4) {
      elements[column + 1] =
        elements[column + 1]! * share + elements[column + 3]! * (1 - share);
    }
  }

  /** @hot */
  protected _resize(renderer: WebGPURenderer): void {
    pictureSizeOf(renderer, size);

    const width = Math.max(1, Math.round(size.x * this._scale));
    const height = Math.max(
      1,
      Math.round(size.y * this._scale * REFLECTION_HEIGHT),
    );

    if (width !== this.target.width || height !== this.target.height) {
      this.target.setSize(width, height);
    }
  }
}
