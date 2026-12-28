import {
  DoubleSide,
  type InstancedBufferAttribute,
  type InstancedBufferGeometry,
  Mesh,
  Vector3,
} from "three";
import {
  attribute,
  float,
  Fn,
  max,
  mix,
  mx_noise_float,
  positionGeometry,
  smoothstep,
  uniform,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { skyLight, throughAir, whiteLight } from "./air";
import { addNumbers, createQuads } from "./quads";
import { asWorn } from "./sight";

const NUMBERS = 4;
/** How long the foam stays. */
const LIFE_SECONDS = 9;
/** Half of its width, as it begins, and what it has gained after a second. */
const HALF_METERS = 3;
const SPREAD_METERS = 5;
/** Over the sea's own triangles, for neither to flicker through the other. */
const OVER_WATER_METERS = 0.3;
/** Of the sea's foam under this sun, and of its water where it is pressed. */
const FOAM_LIGHT = vec3(1.0, 1.12, 1.25);
const PRESSED = vec3(0.02, 0.09, 0.14);
const PRESSED_SHARE = 0.45;

/** A place of the wake, as it was left. */
export type WakePoint = {
  x: number;
  z: number;
  /** To the right of the way it goes, one long */
  rightX: number;
  rightZ: number;
  /** Metres since this wake began */
  alongMeters: number;
  bornSeconds: number;
  /** 0 to 1 */
  strength: number;
};

/** What is known of a spot on the wake. */
type Spot = {
  /** -1 to 1, from the left edge to the right one */
  side: Node<"float">;
  /** Of its life, what is over */
  share: Node<"float">;
  strength: Node<"float">;
  /** Metres since this wake began */
  along: Node<"float">;
};

/**
 * The foam that jets leave on the water. Each piece is written once, as it
 * begins, and joins the one before: the graphics card spreads it and has it
 * fade, and all of them are one draw.
 */
export class Wake extends Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial> {
  protected readonly _count: number;
  protected readonly _eye = uniform(new Vector3());
  protected readonly _now = uniform(0);
  /** What began before is not to be seen any more */
  protected readonly _clearedAt = uniform(0);
  /** Where each piece begins and ends */
  protected readonly _ends: InstancedBufferAttribute;
  /** What is to the right there */
  protected readonly _sides: InstancedBufferAttribute;
  /** Born when, and how far along */
  protected readonly _ages: InstancedBufferAttribute;
  protected readonly _strengths: InstancedBufferAttribute;
  protected readonly _written: readonly InstancedBufferAttribute[];
  protected _next = 0;

  /** @param count The most pieces there are at once */
  constructor(count: number) {
    const geometry = createQuads(count);
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });

    super(geometry, material);
    this._count = count;
    this._ends = addNumbers(geometry, "ends", count);
    this._sides = addNumbers(geometry, "sides", count);
    this._ages = addNumbers(geometry, "ages", count);
    this._strengths = addNumbers(geometry, "strengths", count);
    this._written = [this._ends, this._sides, this._ages, this._strengths];
    this.frustumCulled = false;
    // On the water, and so under all that flies
    this.renderOrder = 0.7;
    this._dress();
  }

  /** The clock of the wake, for what is left on it. */
  get nowSeconds(): number {
    return this._now.value;
  }

  /**
   * Lays a piece between two places, over the oldest if there are too many.
   * @hot
   */
  lay(from: Readonly<WakePoint>, to: Readonly<WakePoint>): void {
    const at = this._next;

    this._next = (at + 1) % this._count;
    this._ends.setXYZW(at, from.x, from.z, to.x, to.z);
    this._sides.setXYZW(at, from.rightX, from.rightZ, to.rightX, to.rightZ);
    this._ages.setXYZW(
      at,
      from.bornSeconds,
      to.bornSeconds,
      from.alongMeters,
      to.alongMeters,
    );
    // The last one says that it was laid at all
    this._strengths.setXYZW(at, from.strength, to.strength, 0, 1);
    for (const numbers of this._written) {
      numbers.addUpdateRange(at * NUMBERS, NUMBERS);
      numbers.needsUpdate = true;
    }
  }

  /** The water is smooth again at once. */
  vanish(): void {
    this._clearedAt.value = this._now.value;
  }

  /** @hot */
  follow(eye: Vector3, seconds: number): void {
    this._eye.value.copy(eye);
    this._now.value += seconds;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  protected _dress(): void {
    const ends = attribute<"vec4">("ends", "vec4");
    const sides = attribute<"vec4">("sides", "vec4");
    const ages = attribute<"vec4">("ages", "vec4");
    const strengths = attribute<"vec4">("strengths", "vec4");
    const isEnd = positionGeometry.x.greaterThan(0);
    const across = positionGeometry.y;
    const age = this._now.sub(isEnd.select(ages.y, ages.x)).toVar();

    this.material.positionNode = Fn(() => {
      const isThere = strengths.w
        .greaterThan(0)
        .and(ages.x.greaterThanEqual(this._clearedAt))
        .and(this._now.sub(ages.y).lessThan(LIFE_SECONDS));
      const half = max(age, 0).sqrt().mul(SPREAD_METERS).add(HALF_METERS);
      const place = isEnd
        .select(ends.zw, ends.xy)
        .add(isEnd.select(sides.zw, sides.xy).mul(across).mul(half))
        .sub(this._eye.xz);
      // As low as the sea itself is ever put
      const water = max(this._eye.y, 1).negate().add(OVER_WATER_METERS);

      return isThere.select(vec3(place.x, water, place.y), vec3(0, 1e6, 0));
    })();

    this._foam({
      side: varying(across),
      share: varying(age.div(LIFE_SECONDS)).saturate(),
      strength: varying(isEnd.select(strengths.y, strengths.x)),
      along: varying(isEnd.select(ages.w, ages.z)),
    });
  }

  /** Paints the foam, and the water that is pressed between it. */
  protected _foam({ side, share, strength, along }: Spot): void {
    const fromMiddle = side.abs();
    const meters = side.mul(
      share.mul(LIFE_SECONDS).sqrt().mul(SPREAD_METERS).add(HALF_METERS),
    );
    // Streaks along the way, and flecks
    const torn = mx_noise_float(vec2(along.mul(0.09), meters.mul(0.55)))
      .add(mx_noise_float(vec2(along.mul(0.5), meters.mul(1.7))).mul(0.6))
      .mul(0.5)
      .add(0.5);
    // Thrown up at both edges, and churned between them while it is new
    const rims = smoothstep(0.35, 0.8, fromMiddle).mul(
      smoothstep(0.8, 1, fromMiddle).oneMinus(),
    );
    const churned = smoothstep(0.2, 0.85, fromMiddle)
      .oneMinus()
      .mul(smoothstep(0, 0.4, share).oneMinus());
    const left = smoothstep(0, 1, share).oneMinus();
    const cover = rims
      .mul(0.9)
      .add(churned.mul(0.8))
      .mul(strength.sqrt())
      .mul(left);
    const foam = smoothstep(
      cover.oneMinus(),
      cover.oneMinus().add(0.35),
      torn,
    ).mul(cover.mul(4).saturate());
    const pressed = smoothstep(0.3, 1, fromMiddle)
      .oneMinus()
      .mul(left)
      .mul(strength)
      .mul(PRESSED_SHARE);
    const cloth = foam.add(pressed.mul(foam.oneMinus())).toVar();
    const begins = smoothstep(0, 0.02, share);

    this.material.colorNode = asWorn(
      throughAir(
        mix(
          PRESSED.mul(skyLight),
          whiteLight.mul(FOAM_LIGHT),
          foam.div(max(cloth, float(1e-3))),
        ),
      ),
    );
    this.material.opacityNode = cloth.mul(begins);
  }
}
