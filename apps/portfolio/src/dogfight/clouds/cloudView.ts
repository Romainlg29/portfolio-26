import { enableBackgroundCompilation } from "@earthkit/globe/rendering";
import {
  AlwaysDepth,
  DepthTexture,
  FloatType,
  HalfFloatType,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  type Scene,
  Vector2,
  type Vector3,
} from "three";
import {
  mix,
  positionGeometry,
  screenUV,
  texture,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type WebGPURenderer } from "three/webgpu";
import type { CloudProbe } from "./CloudProbe";
import { CloudSky } from "./CloudSky";
import { solidScene } from "./solidScene";

/** Before all else that is seen through. */
const RENDER_ORDER = -1e9;

/**
 * What an infrared camera makes of each colour: a clear sky and the sea are
 * cold and dark, clouds and fire are bright.
 */
const LIGHTNESS = vec3(0.3, 0.6, 0.1);
/** How much darker what is blue gets. */
const COLDNESS = 1.9;
const LEAST_BLUE = 0.004;
/** What the helmet's picture is tinted with, as such pictures are. */
const PHOSPHOR = vec3(0.72, 1, 0.8);
/** What is nearer is the pilot's own cockpit and jet, seen as they are. */
export const OWN_METERS = 14;

/** The part of three 0.187's renderer that draws the picture to the screen. */
type Output = { _renderOutput: (target: RenderTarget) => void };

/**
 * Draws a frame with clouds in it. First all that is solid, into a picture of
 * its own with its depth. Then that picture, the clouds over it, and on top what
 * is seen through: flames, smoke and flares are not lost in a cloud behind them.
 */
export class CloudView {
  protected readonly _sky = new CloudSky();
  protected readonly _solid: RenderTarget;
  protected readonly _quad: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  protected readonly _size = new Vector2();
  protected readonly _made: { dispose: () => void }[] = [];
  protected _probe: CloudProbe | null = null;
  /** From 0, as the eye has it, to 1, as an infrared camera does */
  protected readonly _night = uniform(0);
  protected _isComposed = false;
  protected _kept: WebGPURenderer | null = null;

  constructor(samples: number) {
    this._solid = new RenderTarget(1, 1, {
      type: HalfFloatType,
      depthTexture: new DepthTexture(1, 1, FloatType),
      samples,
    });

    const material = new MeshBasicNodeMaterial({
      transparent: true,
      // Never hidden. Without a test WebGL would not keep its depth either, and
      // what is seen through would be over the cockpit
      depthFunc: AlwaysDepth,
      fog: false,
    });

    // Over all of the screen
    material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    this._quad = new Mesh(new PlaneGeometry(2, 2), material);
    this._quad.frustumCulled = false;
    this._quad.renderOrder = RENDER_ORDER;
    this._quad.visible = false;
  }

  /** The picture of what is solid: shaders are to be made for it as well. */
  get target(): RenderTarget {
    return this._solid;
  }

  /** How far off what is solid is, in the frame that is drawn. */
  get depth(): DepthTexture {
    return this._solid.depthTexture!;
  }

  /** Tells of the clouds where the eye is. Made for the first who asks. */
  get probe(): CloudProbe {
    this._probe ??= this._sky.createProbe();

    return this._probe;
  }

  /** To be in the scene, out of sight but while it draws. */
  get object(): Mesh {
    return this._quad;
  }

  /** Has the world outside be shown as the helmet sees it at night, or not. */
  showNight(isShown: boolean): void {
    this._night.value = Number(isShown);
  }

  /** @hot */
  follow(
    eye: Vector3,
    seconds: number,
    camera: PerspectiveCamera,
    renderer: WebGPURenderer,
  ): void {
    this._sky.follow(eye, seconds, camera, renderer);
  }

  /** @hot */
  render(
    renderer: WebGPURenderer,
    scene: Scene,
    camera: PerspectiveCamera,
  ): void {
    const { transparent, opaque } = renderer;

    renderer.getDrawingBufferSize(this._size);
    this._solid.setSize(this._size.x, this._size.y);
    this._compose(camera, renderer.reversedDepthBuffer);
    solidScene.depth.value = this.depth;

    renderer.setRenderTarget(this._solid);
    renderer.transparent = false;
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    renderer.transparent = transparent;
    this._keepOutput(renderer);
    renderer.opaque = false;
    this._quad.visible = true;
    renderer.render(scene, camera);
    this._quad.visible = false;
    renderer.opaque = opaque;
  }

  dispose(): void {
    this._probe?.dispose();
    this._sky.dispose();
    for (const made of this._made) made.dispose();
    this._solid.dispose();
    this._quad.geometry.dispose();
    this._quad.material.dispose();
  }

  /**
   * Three turns a picture to the screen's colours with a solid quad of its own,
   * which would be left out with all that is solid.
   */
  protected _keepOutput(renderer: WebGPURenderer): void {
    if (this._kept === renderer) return;

    this._kept = renderer;
    // The clouds' shader is the longest to make, and they show once it is:
    // earthkit says so to a renderer that it was told of
    enableBackgroundCompilation(renderer);

    const internals = renderer as unknown as Output;
    const turn = internals._renderOutput.bind(renderer);

    internals._renderOutput = (target) => {
      renderer.opaque = true;
      turn(target);
    };
  }

  /** Builds the picture's shader, once. */
  protected _compose(camera: PerspectiveCamera, isReversed: boolean): void {
    if (this._isComposed) return;

    this._isComposed = true;
    const color = texture(this._solid.texture, screenUV);
    const depth = texture(this.depth, screenUV);
    const composed = this._sky.compose(camera, {
      color,
      depth: depth as never,
      disposeOnRebuild: (made) => this._made.push(made),
    });
    const { material } = this._quad;

    // What the depth is for that many meters, from the far end of its range
    const own = camera.near / OWN_METERS;
    const nearness = isReversed ? depth.x : depth.x.oneMinus();
    const isOutside = nearness.lessThan(own);
    const redness = composed.x.div(composed.z.max(LEAST_BLUE)).min(1.5);
    const warmth = composed.xyz.dot(LIGHTNESS).mul(redness.pow(COLDNESS));
    const seen = mix(composed.xyz, PHOSPHOR.mul(warmth), this._night);

    material.colorNode = vec4(isOutside.select(seen, composed.xyz), 1);
    // What is seen through is hidden by what is solid, as it was
    material.depthNode = depth.x;
    material.needsUpdate = true;
  }
}
