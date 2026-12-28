import { type Clouds } from "@earthkit/clouds";
import { type PerspectiveCamera, RenderTarget, Vector3 } from "three";
import { float, screenUV, select, uniform, vec3, vec4 } from "three/tsl";
import {
  NodeMaterial,
  type Node,
  QuadMesh,
  type WebGPURenderer,
} from "three/webgpu";

/** One column looks ahead of the eye, the other towards the sun. */
const COLUMNS = 2;
/** Each a little aside of the last. The clouds are only as fine as the picture. */
const ROWS = 16;
const STEPS = 12;
const EVERY_SECONDS = 0.2;
/** How far ahead of the eye it is told whether that is in a cloud. */
const AHEAD_METERS = 80;
/** From the sea to over the clouds, at the sun's height. */
const TO_SUN_METERS = 8000;
/** Between the first row's direction and the last's, of their length. */
const SPREAD = 0.06;
const CHANNELS = 4;
const FULL = 255;

/**
 * Tells what the clouds do to the light where the eye is. They are only known to
 * the graphics card, which works them out for a picture of a few pixels, some
 * times a second. It is read back when it is done, and nothing waits for it.
 */
export class CloudProbe {
  /** The light that comes through what is just ahead, 0 to 1 */
  ahead = 1;
  /** The light that comes from the sun, 0 to 1 */
  sun = 1;

  protected readonly _topMeters: number;
  protected readonly _camera: PerspectiveCamera;
  protected readonly _way = uniform(new Vector3());
  protected readonly _picture = new RenderTarget(COLUMNS, ROWS, {
    depthBuffer: false,
  });
  protected readonly _material = new NodeMaterial();
  protected readonly _quad = new QuadMesh(this._material);
  protected _untilNext = 0;
  protected _isReading = false;
  protected _hasRead = false;

  /**
   * @param camera Where the eye is on the globe
   * @param sun Towards it, on the globe
   * @param topMeters Over this there is no cloud
   */
  constructor(
    clouds: Clouds,
    camera: PerspectiveCamera,
    sun: Vector3,
    topMeters: number,
  ) {
    const isSun = screenUV.x.greaterThan(0.5);
    const aside = vec3(screenUV.y.sub(0.5).mul(SPREAD));
    const way = select(isSun, vec3(sun.x, sun.y, sun.z), this._way);
    const through = clouds.createTransmittanceAlongRay(camera, {
      steps: STEPS,
    });
    const light = through(
      select(isSun, float(TO_SUN_METERS), float(AHEAD_METERS)),
      way.add(aside).normalize() as Node<"vec3">,
    );

    this._camera = camera;
    this._topMeters = topMeters;
    // The second number says that it was drawn at all
    this._material.fragmentNode = vec4(light, 1, 0, 1);
  }

  /** Whether it has told anything yet. */
  get isReady(): boolean {
    return this._hasRead;
  }

  /**
   * To be called for each frame in which somebody wants to know.
   * @hot
   */
  follow(altitude: number, seconds: number, renderer: WebGPURenderer): void {
    this._untilNext -= seconds;
    if (altitude > this._topMeters && this._hasRead) {
      this.ahead = 1;
      this.sun = 1;

      return;
    }
    if (this._untilNext > 0 || this._isReading) return;

    this._untilNext = EVERY_SECONDS;
    this._draw(renderer);
    void this._read(renderer);
  }

  dispose(): void {
    this._picture.dispose();
    this._material.dispose();
  }

  /** @hot */
  protected _draw(renderer: WebGPURenderer): void {
    const before = renderer.getRenderTarget();

    this._camera.getWorldDirection(this._way.value);
    renderer.setRenderTarget(this._picture);
    this._quad.render(renderer);
    renderer.setRenderTarget(before);
  }

  protected async _read(renderer: WebGPURenderer): Promise<void> {
    this._isReading = true;
    try {
      this._take(
        await renderer.readRenderTargetPixelsAsync(
          this._picture,
          0,
          0,
          COLUMNS,
          ROWS,
        ),
      );
    } catch {
      // The graphics card was lost, and the page is about to say so
    }
    this._isReading = false;
  }

  protected _take(pixels: ArrayLike<number>): void {
    // Its shader is still being made
    if (pixels[1] !== FULL) return;

    let ahead = 0;
    let sun = 0;

    for (let row = 0; row < ROWS; row += 1) {
      const at = row * COLUMNS * CHANNELS;

      ahead += pixels[at]!;
      sun += pixels[at + CHANNELS]!;
    }
    this.ahead = ahead / ROWS / FULL;
    this.sun = sun / ROWS / FULL;
    this._hasRead = true;
  }
}
