import { viewZFromDepth } from "@earthkit/globe/nodes";
import { enableBackgroundCompilation } from "@earthkit/globe/rendering";
import {
  AlwaysDepth,
  CustomToneMapping,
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
  cameraFar,
  cameraNear,
  mix,
  positionGeometry,
  screenUV,
  smoothstep,
  texture,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type WebGPURenderer } from "three/webgpu";
import type { CloudProbe } from "./CloudProbe";
import { CloudSky } from "./CloudSky";
import type { Sky } from "../net/messages";
import { createSightMapping, OWN_METERS, setOwnDepth } from "../scene/sight";
import { solidScene } from "./solidScene";

/** Before all else that is seen through. */
const RENDER_ORDER = -1e9;

/**
 * Nearer than this there is no cloud. earthkit's are so thick that the metre
 * before the dashboard, which has none in it, turned the black cockpit grey.
 */
const CLOUDLESS_METERS = 3;

/** The part of three 0.187's renderer that draws the picture to the screen. */
type Output = { _renderOutput: (target: RenderTarget) => void };

/**
 * Has three resolve a picture's depth with its colours, on a headset too. There it
 * would smooth the edges inside of the chip, which keeps the colours and forgets
 * the depth: all was as far as the sky, and clouds were drawn over the cockpit.
 * Three 0.187 has no other way to say so than this.
 */
const keepDepth = (target: RenderTarget): void => {
  (target as { _autoAllocateDepthBuffer?: boolean })._autoAllocateDepthBuffer =
    false;
};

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
  protected _isComposed = false;
  protected _kept: WebGPURenderer | null = null;

  constructor(samples: number) {
    this._solid = new RenderTarget(1, 1, {
      type: HalfFloatType,
      depthTexture: new DepthTexture(1, 1, FloatType),
      samples,
      // Only the smoothed colours are read, so a phone's chip can keep the rest
      storeMultisampledColorBuffer: false,
    });
    keepDepth(this._solid);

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

  /** Has the clouds be those of a sky, from now on. */
  showSky(sky: Sky): void {
    this._sky.show(sky);
  }

  /** To be in the scene, out of sight but while it draws. */
  get object(): Mesh {
    return this._quad;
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
    this._compose(camera);
    setOwnDepth(camera.near);
    solidScene.depth.value = this.depth;

    renderer.setRenderTarget(this._solid);
    renderer.transparent = false;
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.toneMapping = CustomToneMapping;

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

    renderer.library.addToneMapping(
      createSightMapping(renderer) as never,
      CustomToneMapping,
    );
    internals._renderOutput = (target) => {
      renderer.opaque = true;
      turn(target);
    };
  }

  /** Builds the picture's shader, once. */
  protected _compose(camera: PerspectiveCamera): void {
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
    const meters = viewZFromDepth(depth.x, cameraNear, cameraFar).negate();
    // By and by, for no edge to show along the jet's own nose and wings
    const outside = smoothstep(CLOUDLESS_METERS, OWN_METERS, meters);

    material.colorNode = vec4(mix(color.xyz, composed.xyz, outside), 1);
    // What is seen through is hidden by what is solid, as it was
    material.depthNode = depth.x;
    material.needsUpdate = true;
  }
}
