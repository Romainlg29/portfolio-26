import type { VolumePass } from "@aeronautic/core";
import {
  Color,
  CustomBlending,
  HalfFloatType,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  type Texture,
  Vector2,
} from "three";
import {
  float,
  Fn,
  int,
  positionGeometry,
  screenSize,
  screenUV,
  sin,
  texture,
  textureBicubicLevel,
  textureSize,
  uniform,
  vec2,
  vec4,
} from "three/tsl";
import {
  MeshBasicNodeMaterial,
  type Node,
  type WebGPURenderer,
} from "three/webgpu";
import { deepenOrange } from "@/hangar";

/** Mipmaps up a flame is read again, for what an eye or a lens spreads. */
const GLARES = [
  { level: 2.5, share: 0.05 },
  { level: 4, share: 0.03 },
] as const;
/**
 * How much nearer than it is a thing must be to hide a plume: the coarser jet
 * in the depth has petals that stand a little out of these nozzles.
 */
const BEHIND = 0.98;
/** After all that is seen through. */
const DRAWN_LAST = 20;

const windowSize = new Vector2();
const clearColor = new Color();

/** A picture of the plumes alone, over black that lets all through. */
export const createPlumeTarget = (width = 1, height = 1): RenderTarget =>
  new RenderTarget(width, height, {
    type: HalfFloatType,
    colorSpace: LinearSRGBColorSpace,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });

/**
 * Four reads half a texel off a point: the march starts each of its rays a
 * little before or after the next one's, and this many of them even out.
 */
const SOFTENED = [
  [-0.6, -0.6],
  [0.6, -0.6],
  [-0.6, 0.6],
  [0.6, 0.6],
] as const;

/** The plumes of a picture, and their glare. */
export const readPlumes = (
  picture: Texture,
  place: Node<"vec2">,
  strength: Node<"float">,
): Node<"vec4"> => {
  const size = textureSize(
    texture(picture),
    int(0),
  ) as unknown as Node<"ivec2">;
  const texel = vec2(1).div(vec2(size));
  let read: Node<"vec4"> = vec4(0);

  for (const [across, down] of SOFTENED) {
    const beside = place.add(texel.mul(vec2(across, down)));

    read = read.add(texture(picture, beside, 0).mul(1 / SOFTENED.length));
  }

  let light: Node<"vec3"> = read.rgb;

  for (const { level, share } of GLARES) {
    light = light.add(
      textureBicubicLevel(texture(picture, place), float(level)).rgb.mul(share),
    );
  }

  return vec4(light, read.a).mul(strength);
};

/** How far hot air moves what is seen through it, as a share of the window. */
const SHIMMER = 0.0014;
/** Mipmaps up, a flame's picture is as wide as the hot air round it. */
const HOT_AIR_LEVEL = 5;

/**
 * Heat over the plumes: how far it moves the read of them. The scene's own
 * picture is never read, as that would cost it a pass, so what is behind the
 * hot air stands still.
 */
const shimmerAt = (
  picture: Texture,
  place: Node<"vec2">,
  seconds: Node<"float">,
): Node<"vec2"> => {
  const warmth = texture(picture, place).level(float(HOT_AIR_LEVEL)).r;
  const heat = warmth.div(warmth.add(0.4));
  // As high as it is wide, whatever the window's shape
  const at = place.mul(vec2(screenSize.x.div(screenSize.y), 1));
  const wave = (steps: number, turn: number, pace: number): Node<"float"> =>
    sin(
      at.x
        .mul(steps)
        .add(at.y.mul(steps * turn))
        .add(sin(at.y.mul(steps * 0.7).sub(seconds.mul(pace * 0.6))).mul(1.4))
        .sub(seconds.mul(pace)),
    );

  return vec2(
    wave(47, 0.8, 11).add(wave(113, -1.1, 17).mul(0.6)),
    wave(61, -0.6, 13).add(wave(139, 0.9, 19).mul(0.6)),
  ).mul(heat.mul(SHIMMER));
};

/**
 * The plumes, marched at a share of the window's size and laid over the scene:
 * they are soft, and a march costs by the pixel. What hides them is the lamps'
 * small depth, so the picture being drawn is never read back.
 */
export class PlumeView {
  /** Where aeronautic draws its plumes */
  readonly scene = new Scene();
  readonly target = createPlumeTarget();
  /** What lays them over the scene */
  readonly overlay: Mesh;
  /** How much of them is seen: a cold engine has none */
  readonly strength = uniform(0);
  /** Off for a camera with nothing before the nozzles */
  protected readonly _isHidden = uniform(1);
  protected readonly _scale: number;
  /** The clock of the hot air: a still one for who asked for less motion */
  protected readonly _seconds = uniform(0);

  /**
   * @param scale Of the window, how large they are marched
   * @param hasShimmer Whether hot air is seen round them: one more read
   */
  constructor(scale: number, hasShimmer: boolean) {
    this._scale = scale;

    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
    });

    material.name = "Plumes_Overlay";
    material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    // As it is, less than no blue too: see `emberColor`
    material.fragmentNode = this._layOver(hasShimmer);
    this.overlay = new Mesh(new PlaneGeometry(2, 2), material);
    this.overlay.name = "Plumes_Overlay";
    this.overlay.frustumCulled = false;
    this.overlay.renderOrder = DRAWN_LAST;
    this.overlay.visible = false;
  }

  /**
   * The pass aeronautic's plumes are given.
   * @param depth How far off what may hide them is, over the window
   */
  passBehind(depth: Texture): VolumePass {
    const hiding = texture(depth);
    // One less the depth goes as one over the distance
    const sample = (place: Node<"vec2">): Node<"vec4"> =>
      vec4(
        hiding
          .sample(place)
          .x.oneMinus()
          .mul(this._isHidden.mul(BEHIND))
          .oneMinus(),
      );

    return {
      scene: this.scene,
      backdrop: { depth: { sample } },
    } as unknown as VolumePass;
  }

  /**
   * Draws them as the window's camera sees them.
   * @param seconds Any clock's, for the air to shimmer by
   * @hot
   */
  update(
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    seconds: number,
  ): void {
    this._seconds.value = seconds;
    renderer.getDrawingBufferSize(windowSize);

    const width = Math.max(1, Math.round(windowSize.x * this._scale));
    const height = Math.max(1, Math.round(windowSize.y * this._scale));

    if (width !== this.target.width || height !== this.target.height) {
      this.target.setSize(width, height);
    }

    this._isHidden.value = 1;
    this._draw(renderer, camera, this.target);
  }

  /**
   * Draws them for another camera, which nothing hides them from.
   * @hot
   */
  drawFor(
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    target: RenderTarget,
  ): void {
    this._isHidden.value = 0;
    this._draw(renderer, camera, target);
  }

  dispose(): void {
    this.target.dispose();
    this.overlay.geometry.dispose();
    (this.overlay.material as MeshBasicNodeMaterial).dispose();
  }

  /** What is laid over the scene, and in its alpha what that hides of it. */
  protected _layOver(hasShimmer: boolean): Node<"vec4"> {
    const { texture: picture } = this.target;

    return Fn(() => {
      const moved = hasShimmer
        ? shimmerAt(picture, screenUV, this._seconds)
        : vec2(0);
      const flames = readPlumes(
        picture,
        screenUV.add(moved),
        this.strength,
      ).toVar();

      return vec4(deepenOrange(flames.rgb), flames.a);
    })();
  }

  /** @hot */
  protected _draw(
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    target: RenderTarget,
  ): void {
    renderer.getClearColor(clearColor as never);

    const clearAlpha = renderer.getClearAlpha();

    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(target);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(clearColor, clearAlpha);
  }
}
