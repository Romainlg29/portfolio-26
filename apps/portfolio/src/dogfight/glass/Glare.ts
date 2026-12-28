import {
  AdditiveBlending,
  type BufferGeometry,
  type DepthTexture,
  Mesh,
  type PerspectiveCamera,
  Vector2,
  Vector3,
} from "three";
import {
  cross,
  dot,
  exp,
  float,
  floor,
  fract,
  fwidth,
  max,
  normalize,
  positionGeometry,
  pow,
  select,
  smoothstep,
  sqrt,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { SUN_DIRECTION, sunLight } from "../scene/air";
import { clearOfFrame, type OnGlass, onGlass } from "./canopyGlass";
import { shareOf } from "./shareOf";

/** Over the flames and the mist, and under the drops. */
const RENDER_ORDER = 20;
/** Further from where the pilot looks, the sun lights no glass in sight. */
const SEEN_COSINE = Math.cos((70 * Math.PI) / 180);
/** Fully there within this of where the pilot looks. */
const NEAR_COSINE = Math.cos((38 * Math.PI) / 180);
/** What the glass scatters far from the sun and close to it. */
const VEIL = 0.1;
const GLOW = 0.15;
const RAY = 0.24;
const SCRATCH = 1.6;
/** In metres: how wide a scratch is, and what one is sought for in. */
const SCRATCH_WIDTH = 0.00035;
const SCRATCH_CELLS = [0.021, 0.034, 0.057] as const;
/** Where it is looked whether the sun shows, round it, of the picture's height. */
const LOOKS = 8;
const LOOK_RADIUS = 0.014;

/** The rays that a wiped pane draws out of a light: which way, and how thin. */
const RAYS = [
  [0.45, 260],
  [1.32, 520],
  [2.5, 340],
] as const;

/** The sun as the glass sees it, set anew for each frame. */
const createSun = () => ({
  direction: uniform(new Vector3()),
  eye: uniform(new Vector3()),
  /** Where it is in the picture, from the upper left corner */
  place: uniform(new Vector2()),
  /** How wide the picture is for its height */
  aspect: uniform(1),
  strength: uniform(0),
});

type Sun = ReturnType<typeof createSun>;

/**
 * What of the sun is not behind the land or the airframe: worked out for each of
 * the glass's corners, of which there are few, and not for each pixel.
 */
const shownShare = (depth: DepthTexture, { place, aspect }: Sun) => {
  let shown: Node<"float"> = float(0);

  for (let look = 0; look < LOOKS; look += 1) {
    const angle = (look / LOOKS) * Math.PI * 2;
    // Every other one is closer in
    const radius = LOOK_RADIUS * (look % 2 === 0 ? 1 : 0.45);
    const at = place.add(
      vec2(
        float(Math.cos(angle) * radius).div(aspect),
        float(Math.sin(angle) * radius),
      ),
    );
    const isOutside = at.x
      .min(at.y)
      .lessThan(0)
      .or(at.x.max(at.y).greaterThan(1));
    // Nothing solid is there: as far as can be, whichever way depth is kept
    const { x: solid } = texture(depth, at.clamp(0, 1)).level(float(0));
    const isSky = solid.lessThanEqual(0).or(solid.greaterThanEqual(1));

    shown = shown.add(select(isOutside.or(isSky), float(1 / LOOKS), float(0)));
  }

  return varying(shown);
};

/** Fine scratches: those that lie across the way to the sun light up. */
const scratches = (
  { place }: OnGlass,
  toSun: Node<"vec2">,
  cell: number,
): Node<"float"> => {
  const cells = place.div(cell);
  const pixel = max(fwidth(cells.x), fwidth(cells.y));
  const index = floor(cells).add(cell * 1000);
  const inCell = fract(cells).sub(0.5);
  const angle = shareOf(index, 1).mul(Math.PI);
  const along = vec2(angle.cos(), angle.sin());
  const across = vec2(angle.sin().negate(), angle.cos());
  const width = float(SCRATCH_WIDTH / cell);
  // Never thinner than a pixel, but fainter then
  const drawn = max(width, pixel);
  const aside = dot(inCell, across)
    .sub(shareOf(index, 2).sub(0.5).mul(0.5))
    .abs();
  const line = smoothstep(0, drawn, aside).oneMinus().mul(width.div(drawn));
  const end = smoothstep(0.12, 0.42, dot(inCell, along).abs()).oneMinus();
  const isAcross = pow(dot(across, toSun).abs(), 10);

  return line.mul(end).mul(isAcross).mul(shareOf(index, 3));
};

/**
 * The sun's light in the canopy's glass: a soft veil, a few rays and the fine
 * scratches round it. It is drawn on the glass, so that the instruments and the
 * frame, which are before it, stay as dark as they are.
 */
export class Glare extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  protected readonly _sun = createSun();
  protected readonly _ahead = new Vector3();

  /** @param depth How far off what is solid is, in the frame that is drawn */
  constructor(glass: BufferGeometry, depth: DepthTexture) {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
    });

    super(glass, material);
    this.name = "CanopyGlare";
    this.frustumCulled = false;
    this.renderOrder = RENDER_ORDER;
    this.visible = false;
    material.colorNode = this._shine(depth);
  }

  /**
   * To be told after the jet has its attitude.
   * @param light What reaches the glass, 0 to 1
   * @hot
   */
  follow(camera: PerspectiveCamera, light: number): void {
    const { direction, eye, place, aspect, strength } = this._sun;
    const towards = camera.getWorldDirection(this._ahead).dot(SUN_DIRECTION);
    const near = Math.min(
      Math.max((towards - SEEN_COSINE) / (NEAR_COSINE - SEEN_COSINE), 0),
      1,
    );

    strength.value = light * near * near * (3 - 2 * near);
    this.visible = strength.value > 0.01;
    if (!this.visible) return;

    this.updateWorldMatrix(true, false);
    eye.value.copy(camera.position);
    this.worldToLocal(eye.value);
    direction.value.copy(camera.position).add(SUN_DIRECTION);
    this.worldToLocal(direction.value).sub(eye.value).normalize();
    aspect.value = camera.aspect;

    const at = this._ahead.copy(camera.position).add(SUN_DIRECTION);

    at.project(camera);
    place.value.set(at.x / 2 + 0.5, 0.5 - at.y / 2);
  }

  override dispose(): void {
    this.material.dispose();
  }

  protected _shine(depth: DepthTexture): Node<"vec3"> {
    const { direction, eye, strength } = this._sun;
    const glass = onGlass();
    const look = normalize(positionGeometry.sub(eye));
    const facing = dot(look, direction);
    /** About how many radians the sun is away */
    const apart = sqrt(facing.oneMinus().max(0).mul(2)).toVar();
    const aside = direction.sub(look.mul(facing));
    const toSun = normalize(
      vec2(dot(aside, glass.round), aside.z).add(vec2(1e-5, 0)),
    );
    const veil = exp(apart.mul(-3.4))
      .mul(VEIL)
      .add(exp(apart.mul(-12)).mul(GLOW));
    let marks: Node<"float"> = float(0);

    for (const cell of SCRATCH_CELLS) {
      marks = marks.add(scratches(glass, toSun, cell));
    }

    return sunLight
      .mul(
        veil
          .add(
            this._rays(look)
              .mul(exp(apart.mul(-6)))
              .mul(RAY),
          )
          .add(marks.mul(exp(apart.mul(-5.5))).mul(SCRATCH)),
      )
      .mul(strength)
      .mul(shownShare(depth, this._sun))
      .mul(clearOfFrame(depth));
  }

  /** Rays that stand still on the glass, through the sun. */
  protected _rays(look: Node<"vec3">): Node<"float"> {
    const { direction } = this._sun;
    const right = normalize(cross(direction, vec3(0, 1, 0.01)));
    const up = cross(right, direction);
    const way = normalize(
      vec2(dot(look, right), dot(look, up)).add(vec2(1e-6, 0)),
    );
    let rays: Node<"float"> = float(0);

    for (const [angle, thinness] of RAYS) {
      const along = dot(way, vec2(Math.cos(angle), Math.sin(angle)));

      rays = rays.add(pow(along.abs(), thinness));
    }

    return rays;
  }
}
