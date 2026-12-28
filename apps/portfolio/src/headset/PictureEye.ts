import { Matrix4, PerspectiveCamera } from "three";
import { uniform } from "three/tsl";

/** Wider than both eyes, for a head that turns before the next is drawn. */
const MARGIN = 1.08;
/** The pictures are drawn in one frame out of so many. */
const FRAMES_APART = 2;
/** Less than this and the last ones still do. */
const LEAST_METERS = 0.003;
const LEAST_RADIANS = 0.005;

/**
 * The camera that what is laid over the window is drawn for: the floor's
 * reflection, the lamps' light and the flames. On the page it is the window's
 * own. In a headset it stands between the eyes, and each eye looks its pixels
 * up through it, so it need not move in every frame: see `pictureLens`.
 */
export class PictureEye {
  readonly isWorn = uniform(0);
  /** From the scene to its window */
  readonly through = uniform(new Matrix4());

  protected readonly _camera = new PerspectiveCamera();
  protected _frame = 0;

  /** Whether the pictures may be drawn in this frame. @hot */
  get isDue(): boolean {
    return this.isWorn.value === 0 || this._frame === 0;
  }

  wear(): void {
    this.isWorn.value = 1;
    this._frame = 0;
  }

  takeOff(): void {
    this.isWorn.value = 0;
  }

  /**
   * Takes in where the head is, before anything of a frame is drawn.
   * @param camera Between the eyes, and as wide as both
   * @hot
   */
  follow(camera: PerspectiveCamera): void {
    const own = this._camera;

    this._frame = (this._frame + 1) % FRAMES_APART;
    if (this._frame !== 0) return;
    if (
      own.position.distanceTo(camera.position) < LEAST_METERS &&
      own.quaternion.angleTo(camera.quaternion) < LEAST_RADIANS
    ) {
      return;
    }

    own.position.copy(camera.position);
    own.quaternion.copy(camera.quaternion);
    own.near = camera.near;
    own.far = camera.far;
    own.coordinateSystem = camera.coordinateSystem;
    own.projectionMatrix.copy(camera.projectionMatrix);
    own.projectionMatrix.elements[0]! /= MARGIN;
    own.projectionMatrix.elements[5]! /= MARGIN;
    own.projectionMatrixInverse.copy(own.projectionMatrix).invert();
    own.updateMatrixWorld();
    this.through.value.multiplyMatrices(
      own.projectionMatrix,
      own.matrixWorldInverse,
    );
  }

  /** The camera to draw them with. @hot */
  of(camera: PerspectiveCamera): PerspectiveCamera {
    return this.isWorn.value === 0 ? camera : this._camera;
  }
}

export const pictureEye = new PictureEye();
