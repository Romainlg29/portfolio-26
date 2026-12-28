import type { VolumePass } from "@aeronautic/core";
import {
  Color,
  CustomBlending,
  Group,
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
  sin,
  texture,
  textureBicubicLevel,
  textureSize,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import {
  MeshBasicNodeMaterial,
  type Node,
  type WebGPURenderer,
} from "three/webgpu";
import { deepenOrange, FLAME } from "@/hangar";
import { strongestOf } from "@/hangar/flameColors";
import { placeOverWindow } from "@/headset/pictureLens";
import { pictureSizeOf } from "@/headset/pictureSize";
import { flameDepth } from "./flameDepth";

/** Mipmaps up a flame is read again, for what an eye or a lens spreads. */
const GLARES = [
  { level: 2.5, share: 0.05 },
  { level: 4, share: 0.03 },
] as const;
/**
 * How much nearer than it is a thing must be to hide a plume from the march,
 * which sees the coarser jet, a few pixels at a time. What is as near as the
 * petals is left to the window's own depth: see `flameDepth`.
 */
const BEHIND = 0.92;
/** And how far round a point all must hide it, in pixels of that depth. */
const HIDDEN_ROUND = 1.6;
/** After all that is seen through. */
const DRAWN_LAST = 20;
/** Between the two, where they are at their brightest. */
const FLAMES_AT = [0, FLAME.heightMeters, FLAME.exitMeters + 1] as const;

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

/** The plumes of a picture, without the comb of their march. */
const readFlames = (picture: Texture, place: Node<"vec2">): Node<"vec4"> => {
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

  return read;
};

/** What an eye or a lens spreads of them, over what stands before them too. */
const readGlare = (picture: Texture, place: Node<"vec2">): Node<"vec3"> => {
  let light: Node<"vec3"> = vec3(0);

  for (const { level, share } of GLARES) {
    light = light.add(
      textureBicubicLevel(texture(picture, place), float(level)).rgb.mul(share),
    );
  }

  return light;
};

/** The plumes of a picture, and their glare. */
export const readPlumes = (
  picture: Texture,
  place: Node<"vec2">,
  strength: Node<"float">,
): Node<"vec4"> =>
  readFlames(picture, place)
    .add(vec4(readGlare(picture, place), 0))
    .mul(strength);

/** A picture laid over the whole window, that hides what its alpha says. */
const createOverlay = (
  name: string,
  picture: Node<"vec4">,
  depth: Node<"float"> | null,
): Mesh => {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: depth !== null,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  });

  material.name = name;
  material.vertexNode = vec4(positionGeometry.xy, 0, 1);
  material.depthNode = depth;
  // As it is, less than no blue too: see `emberColor`
  material.fragmentNode = picture;

  const overlay = new Mesh(new PlaneGeometry(2, 2), material);

  overlay.name = name;
  overlay.frustumCulled = false;
  overlay.renderOrder = DRAWN_LAST;

  return overlay;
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
  const warmth = strongestOf(
    texture(picture, place).level(float(HOT_AIR_LEVEL)).rgb,
  );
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
  readonly overlay = new Group();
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

    this.overlay.name = "Plumes_Overlay";
    this.overlay.visible = false;
    this.overlay.add(
      createOverlay("Plumes_Flames", this._layOver(hasShimmer), flameDepth()),
      createOverlay("Plumes_Glare", this._spread(), null),
    );
  }

  /**
   * The pass aeronautic's plumes are given.
   * @param depth How far off what may hide them is, over the window
   */
  passBehind(depth: Texture): VolumePass {
    const hiding = texture(depth);
    // One less the depth goes as one over the distance
    const sample = (place: Node<"vec2">): Node<"vec4"> => {
      const size = textureSize(hiding, int(0)) as unknown as Node<"ivec2">;
      const texel = vec2(HIDDEN_ROUND).div(vec2(size));
      const at = (across: number, down: number): Node<"float"> =>
        hiding.sample(place.add(texel.mul(vec2(across, down)))).x;
      const farthest = at(1, 0).max(at(-1, 0)).max(at(0, 1)).max(at(0, -1));

      return vec4(
        farthest.oneMinus().mul(this._isHidden.mul(BEHIND)).oneMinus(),
      );
    };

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
    pictureSizeOf(renderer, windowSize);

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
    for (const { geometry, material } of this.overlay.children as Mesh[]) {
      geometry.dispose();
      (material as MeshBasicNodeMaterial).dispose();
    }
  }

  /** What is laid over the scene, and in its alpha what that hides of it. */
  protected _layOver(hasShimmer: boolean): Node<"vec4"> {
    const { texture: picture } = this.target;

    return Fn(() => {
      const place = placeOverWindow(FLAMES_AT).toVar();
      const moved = hasShimmer
        ? shimmerAt(picture, place, this._seconds)
        : vec2(0);
      const flames = readFlames(picture, place.add(moved))
        .mul(this.strength)
        .toVar();

      return vec4(deepenOrange(flames.rgb), flames.a);
    })();
  }

  /** Their glare, which is before all that they stand behind. */
  protected _spread(): Node<"vec4"> {
    return vec4(
      deepenOrange(
        readGlare(this.target.texture, placeOverWindow(FLAMES_AT))
          .mul(this.strength)
          .toVar(),
      ),
      0,
    );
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
