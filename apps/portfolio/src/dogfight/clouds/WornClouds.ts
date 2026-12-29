import {
  Group,
  HalfFloatType,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  type Texture,
  Vector2,
  type Vector3,
} from "three";
import {
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  float,
  int,
  positionGeometry,
  texture,
  textureSize,
  uniform,
  vec2,
  vec4,
} from "three/tsl";
import {
  MeshBasicNodeMaterial,
  type Node,
  NodeMaterial,
  QuadMesh,
  type WebGPURenderer,
} from "three/webgpu";
import { enableBackgroundCompilation } from "@earthkit/globe/rendering";
import { rayThroughWindow } from "@/headset/pictureLens";
import { type Pass, recordPasses } from "@/scene/rehearse";
import type { Sky } from "../net/messages";
import { asWorn, OWN_METERS } from "../scene/sight";
import { isStormy } from "../sky/airOf";
import { CLOUD_MIDDLE_METERS, CloudSky } from "./CloudSky";

/** Before all else that is seen through. */
const RENDER_ORDER = -1e9;
/** Clouds without a distance of their own are behind all but the sky. */
const FARTHEST_SHARE = 0.9;
/** Around a pixel of the distances, in pixels. */
const CORNERS = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
] as const;
const METERS_A_KILOMETER = 1000;
/** Farther than this none is: earthkit says so where a ray meets no cloud. */
const MOST_KILOMETERS = 60_000;
/** Of a look along the horizon, which never comes to the clouds. */
const LEAST_SLOPE = 0.01;
/** Of the picture's width and height, what the eyes see of it. */
const SEEN_SHARE = 0.94;
/** Less than this of a cloud is not worth its place in the picture. */
const LEAST_COVER = 0.002;

type Pane = Mesh<PlaneGeometry, MeshBasicNodeMaterial>;

/** What earthkit draws the clouds into: their light, and how far off they are. */
type CloudPicture = { renderTarget: RenderTarget };

const isCloudPicture = (made: object): made is CloudPicture =>
  "renderTarget" in made &&
  (made as CloudPicture).renderTarget.textures.length === 2;

/** What there is to be seen in a frame. */
export type CloudMoment = {
  eye: Vector3;
  sky: Sky;
  seconds: number;
  /** How wide a picture it is worth */
  pixels: number;
  /** Whether to draw them anew: the picture of a moment ago will do for one frame */
  isDue: boolean;
};

/**
 * The page's clouds for a headset. They are far enough for both eyes to see the
 * same, so they are drawn once, from between the eyes, and each eye looks them
 * up by the way it looks. What is nearer than a cloud hides it: earthkit also
 * tells how far off each is.
 *
 * Nothing is made before it is asked for: the page itself never needs it.
 */
export class WornClouds extends Group {
  protected readonly _made: { dispose: () => void }[] = [];
  protected readonly _picture = new RenderTarget(1, 1, {
    type: HalfFloatType,
    depthBuffer: false,
  });
  protected readonly _size = new Vector2();
  /** From the scene to its place in the picture */
  protected readonly _through = uniform(new Matrix4());
  /** The clouds' light and cover, as earthkit has them */
  protected readonly _light = new NodeMaterial();
  /** From the eye up to the middle of the clouds' layer, or down with a minus */
  protected readonly _layerMeters = uniform(0);
  protected readonly _drawing = new QuadMesh(this._light);
  /** What they are drawn through */
  protected readonly _wide = new PerspectiveCamera();
  protected _passedSeconds = 0;
  protected _sky: CloudSky | null = null;
  protected _distances: Texture | null = null;

  constructor() {
    super();
    this.visible = false;
    this._light.name = "WornClouds";
  }

  /**
   * Makes them, for who is likely to put a headset on.
   * @param camera Between the eyes, as wide as both: it is looked through
   */
  prepare(camera: PerspectiveCamera, renderer: WebGPURenderer): CloudSky {
    if (this._sky) return this._sky;

    const sky = new CloudSky("low");
    const isReversed = renderer.reversedDepthBuffer;

    this._sky = sky;
    enableBackgroundCompilation(renderer);
    this._light.fragmentNode = sky.compose(camera, {
      color: vec4(0),
      // Nothing solid is there yet
      depth: float(isReversed ? 0 : 1),
      disposeOnRebuild: (made) => this._keep(made),
    });
    this.add(this._createPane(camera.far, isReversed));

    return sky;
  }

  /** What their shaders are to be made for, but those of the eyes' pictures. */
  passesOf(renderer: WebGPURenderer, camera: PerspectiveCamera): Pass[] {
    this.prepare(camera, renderer);

    return recordPasses(renderer, () => this._render(renderer));
  }

  /**
   * Draws them, before the eyes' own pictures.
   * @hot
   */
  draw(
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    { eye, sky, seconds, pixels, isDue }: CloudMoment,
  ): void {
    const clouds = this.prepare(camera, renderer);

    this.visible = !isStormy(sky);
    if (!this.visible) return;

    this._passedSeconds += seconds;
    if (!isDue) return;

    const { _wide: wide } = this;

    this._widen(camera);
    clouds.show(sky);
    clouds.follow(eye, this._passedSeconds, wide, renderer);
    this._passedSeconds = 0;
    this._through.value.multiplyMatrices(
      wide.projectionMatrix,
      wide.matrixWorldInverse,
    );
    this._layerMeters.value = CLOUD_MIDDLE_METERS - eye.y;
    this._size.set(pixels, Math.round(pixels / camera.aspect));
    this._picture.setSize(this._size.x, this._size.y);
    this._render(renderer);
  }

  override dispose(): void {
    this._sky?.dispose();
    for (const made of this._made) made.dispose();
    this._picture.dispose();
    this._light.dispose();
    for (const pane of this.children as Pane[]) {
      pane.geometry.dispose();
      pane.material.dispose();
    }
  }

  /** Sees what the eyes do, and a little more for a head that turns. @hot */
  protected _widen(camera: PerspectiveCamera): void {
    const { _wide: wide } = this;

    camera.updateMatrixWorld();
    wide.copy(camera, false);
    wide.matrixAutoUpdate = false;
    // It has no parent, and stands where the other does in the world
    wide.matrix.copy(camera.matrixWorld);
    // Across and down: the first numbers of the first two columns
    wide.projectionMatrix.elements[0]! *= SEEN_SHARE;
    wide.projectionMatrix.elements[5]! *= SEEN_SHARE;
    wide.projectionMatrixInverse.copy(wide.projectionMatrix).invert();
    wide.updateMatrixWorld(true);
  }

  /** @hot */
  protected _render(renderer: WebGPURenderer): void {
    const before = renderer.getRenderTarget();

    // earthkit draws for the whole window, which here is both eyes' pictures
    renderer.getDrawingBufferSize = this._measure;
    renderer.setRenderTarget(this._picture);
    this._drawing.render(renderer);
    renderer.setRenderTarget(before);
    // Its class's own is seen again
    delete (renderer as Partial<WebGPURenderer>).getDrawingBufferSize;
  }

  /** @hot */
  protected readonly _measure = (size: Vector2): Vector2 =>
    size.copy(this._size);

  protected _keep(made: { dispose: () => void }): void {
    this._made.push(made);
    if (isCloudPicture(made)) {
      this._distances = made.renderTarget.textures[1]!;
    }
  }

  protected _createPane(farMeters: number, isReversed: boolean): Pane {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const pane = new Mesh(new PlaneGeometry(2, 2), material);
    const ray = rayThroughWindow().normalize().toVar();
    // By the way it looks alone: no cloud is near
    const seen = this._through.mul(vec4(ray, 0)).toVar();
    const place = seen.xy
      .div(seen.w.max(0.01))
      .mul(vec2(0.5, -0.5))
      .add(0.5)
      .toVar();
    const clouds = texture(this._picture.texture, place);
    // A missile's picture may look where the wearer does not
    const isInside = place
      .sub(0.5)
      .abs()
      .lessThan(0.5)
      .all()
      .and(seen.w.greaterThan(0));
    const depth = this._depthAlong(ray, place, farMeters);
    const cover = clouds.a.mul(isInside.toFloat()).toVar();

    // Over all of each eye's picture
    material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    material.colorNode = asWorn(clouds.rgb.div(clouds.a.max(LEAST_COVER)));
    material.opacityNode = cover;
    material.depthNode = isReversed ? depth : depth.mul(0.5).add(0.5);
    pane.frustumCulled = false;
    pane.renderOrder = RENDER_ORDER;

    return pane;
  }

  /** How deep in an eye's picture the cloud is that a ray meets. */
  protected _depthAlong(
    ray: Node<"vec3">,
    place: Node<"vec2">,
    farMeters: number,
  ): Node<"float"> {
    if (!this._distances) throw new Error("earthkit's clouds are not far off");

    const distances = texture(this._distances);
    const texel = vec2(1).div(
      vec2(textureSize(distances, int(0)) as unknown as Node<"ivec2">),
    );
    // A cloud's soft edge is spread to where no ray met it: it is as far there
    const nearest = CORNERS.map(
      ([x, y]) => distances.sample(place.add(texel.mul(vec2(x, y)))).x,
    ).reduce((least, other) => least.min(other));
    // Older frames may have one where this one's rays met none
    const toLayer = this._layerMeters.abs().div(ray.y.abs().max(LEAST_SLOPE));
    const meters = nearest
      .greaterThan(MOST_KILOMETERS)
      .select(toLayer, nearest.mul(METERS_A_KILOMETER))
      .clamp(OWN_METERS, farMeters * FARTHEST_SHARE);
    const point = cameraPosition.add(ray.mul(meters));
    const drawn = cameraProjectionMatrix.mul(
      cameraViewMatrix.mul(vec4(point, 1)),
    );

    return drawn.z.div(drawn.w);
  }
}
