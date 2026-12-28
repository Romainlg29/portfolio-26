import {
  type DataTexture,
  type InstancedBufferAttribute,
  type InstancedBufferGeometry,
  Mesh,
  Vector3,
} from "three";
import {
  attribute,
  cameraPosition,
  cos,
  cross,
  dot,
  Fn,
  length,
  max,
  mix,
  mod,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  eyeDirection,
  skyLight,
  sunLight,
  sunDirection,
  throughAir,
  towardsSun,
} from "./air";
import { createPuffTexture } from "./puffTexture";
import { addNumbers, createQuads } from "./quads";
import { createShares } from "./random";
import { CLEAR_DAY } from "../sky/airOf";
import { asWorn } from "./sight";

/** The clouds come again after this many metres, too far off to be seen. */
const PERIOD_METERS = 36_000;
const SEEN_METERS = 17_500;
const FADES_METERS = 13_000;
/** Nearer than this one is in it, and it opens. */
const CLOSEST_METERS = 30;
const CLEAR_METERS = 260;
/** Over the summits round the gulf. */
const BASE_METERS = 1900;
const SORT_SECONDS = 0.2;

const SHADE = vec3(0.55, 0.69, 0.88);
const LIT = vec3(2.5, 2.38, 2.2).div(vec3(...CLEAR_DAY.sun));

export type CloudCount = { clouds: number; puffs: number };

const NUMBERS = 4;
const fromEye = new Vector3();

/** A sky of small cumulus, each a heap of soft balls lit by the sun. */
export class Clouds extends Mesh<
  InstancedBufferGeometry,
  MeshBasicNodeMaterial
> {
  protected readonly _texture: DataTexture;
  protected readonly _eye = uniform(new Vector3());
  /** x, y, z and radius of each ball, as they were made */
  protected readonly _places: Float32Array;
  /** Its turn, its height in its cloud, and how thick it is */
  protected readonly _looks: Float32Array;
  protected readonly _placesDrawn: InstancedBufferAttribute;
  protected readonly _looksDrawn: InstancedBufferAttribute;
  protected readonly _order: number[];
  protected readonly _distances: Float32Array;
  protected _secondsToSort = 0;
  protected readonly _isFarther = (left: number, right: number): number =>
    this._distances[right]! - this._distances[left]!;

  constructor(count: CloudCount) {
    const total = count.clouds * count.puffs;
    const geometry = createQuads(total);
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    super(geometry, material);
    this._texture = createPuffTexture();
    this._places = new Float32Array(total * NUMBERS);
    this._looks = new Float32Array(total * NUMBERS);
    this._placesDrawn = addNumbers(geometry, "place", total);
    this._looksDrawn = addNumbers(geometry, "look", total);
    this._order = Array.from({ length: total }, (_none, index) => index);
    this._distances = new Float32Array(total);
    this.frustumCulled = false;
    this.renderOrder = 2;
    this._pile(count);
    this._dress();
  }

  /** @hot */
  follow(eye: Vector3, seconds: number): void {
    this._eye.value.copy(eye);
    this._secondsToSort -= seconds;
    if (this._secondsToSort > 0) return;

    this._secondsToSort = SORT_SECONDS;
    this._sort(eye);
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this._texture.dispose();
  }

  /** Heaps the balls: wide at the base, and small at the top. */
  protected _pile({ clouds, puffs }: CloudCount): void {
    const random = createShares(23);

    for (let cloud = 0; cloud < clouds; cloud += 1) {
      const x = random() * PERIOD_METERS;
      const z = random() * PERIOD_METERS;
      const size = 420 + 900 * random() ** 2;
      const base = BASE_METERS + random() * 350;

      for (let puff = 0; puff < puffs; puff += 1) {
        const angle = random() * Math.PI * 2;
        const reach = Math.sqrt(random());
        const lift = random() ** 1.4 * (1 - reach * 0.75);
        const radius = size * (0.34 + 0.3 * random()) * (1 - lift * 0.35);
        const at = (cloud * puffs + puff) * NUMBERS;

        this._places[at] = x + Math.cos(angle) * reach * size * 1.25;
        this._places[at + 1] = base + lift * size * 1.15 + radius * 0.35;
        this._places[at + 2] = z + Math.sin(angle) * reach * size;
        this._places[at + 3] = radius;
        this._looks[at] = random() * Math.PI * 2;
        this._looks[at + 1] = lift;
        this._looks[at + 2] = 0.8 + 0.2 * random();
      }
    }
  }

  /**
   * Puts the farthest first, as what is seen through has to be.
   * @hot
   */
  protected _sort(eye: Vector3): void {
    const { _places: places, _distances: distances, _order: order } = this;

    for (let i = 0; i < order.length; i += 1) {
      const at = i * NUMBERS;

      fromEye.set(
        wrap(places[at]! - eye.x),
        places[at + 1]! - eye.y,
        wrap(places[at + 2]! - eye.z),
      );
      distances[i] = fromEye.lengthSq();
    }

    order.sort(this._isFarther);

    const placesDrawn = this._placesDrawn.array;
    const looksDrawn = this._looksDrawn.array;

    for (let i = 0; i < order.length; i += 1) {
      const from = order[i]! * NUMBERS;
      const to = i * NUMBERS;

      for (let j = 0; j < NUMBERS; j += 1) {
        placesDrawn[to + j] = places[from + j]!;
        looksDrawn[to + j] = this._looks[from + j]!;
      }
    }

    this._placesDrawn.needsUpdate = true;
    this._looksDrawn.needsUpdate = true;
  }

  protected _dress(): void {
    const place = attribute<"vec4">("place", "vec4");
    const look = attribute<"vec4">("look", "vec4");
    const away = place.xyz.sub(this._eye);
    const half = PERIOD_METERS / 2;
    const center = vec3(
      mod(away.x.add(half), PERIOD_METERS).sub(half),
      away.y,
      mod(away.z.add(half), PERIOD_METERS).sub(half),
    );
    const toEye = varying(normalize(center.negate()));
    const right = varying(normalize(cross(vec3(0, 1, 0), toEye)));
    const up = varying(cross(toEye, right));
    const corner = positionGeometry.xy;

    this.material.positionNode = center
      .add(right.mul(corner.x).mul(place.w))
      .add(up.mul(corner.y).mul(place.w));

    const spot = varying(corner);
    const turned = varying(
      vec2(
        corner.x.mul(cos(look.x)).sub(corner.y.mul(sin(look.x))),
        corner.x.mul(sin(look.x)).add(corner.y.mul(cos(look.x))),
      ),
    );
    const lift = varying(look.y);
    const thickness = texture(this._texture, turned.mul(0.5).add(0.5)).x;
    const distance = positionWorld.sub(cameraPosition).length();

    this.material.colorNode = Fn(() => {
      const depth = max(length(spot).pow(2).oneMinus(), 0).sqrt();
      const normal = right
        .mul(spot.x)
        .add(up.mul(spot.y))
        .add(toEye.mul(depth));
      const facing = dot(normal, sunDirection).mul(0.5).add(0.5);
      const light = facing.mul(0.62).add(lift.mul(0.55)).add(0.08).saturate();
      // Thin edges before the sun let it through
      const through = pow(towardsSun(eyeDirection()), 7)
        .mul(thickness.oneMinus())
        .mul(1.2);

      return asWorn(
        throughAir(
          mix(SHADE.mul(skyLight), LIT.mul(sunLight), light).add(
            sunLight.mul(through),
          ),
        ),
      );
    })();
    this.material.opacityNode = thickness
      .mul(varying(look.z))
      .mul(smoothstep(CLOSEST_METERS, CLEAR_METERS, distance))
      .mul(smoothstep(FADES_METERS, SEEN_METERS, distance).oneMinus());
  }
}

/** The nearest of the places that come again each period. */
const wrap = (meters: number): number =>
  meters - Math.round(meters / PERIOD_METERS) * PERIOD_METERS;
