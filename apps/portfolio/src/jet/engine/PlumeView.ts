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
  int,
  positionGeometry,
  screenUV,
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

  /** @param scale Of the window, how large they are marched */
  constructor(scale: number) {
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
    material.colorNode = readPlumes(
      this.target.texture,
      screenUV,
      this.strength,
    );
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
   * @hot
   */
  update(renderer: WebGPURenderer, camera: PerspectiveCamera): void {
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
