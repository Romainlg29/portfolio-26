import {
  AddEquation,
  CustomBlending,
  type DataTexture,
  type InstancedBufferAttribute,
  type InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type Vector3Like,
  Vector3,
} from "three";
import {
  attribute,
  cameraPosition,
  cameraWorldMatrix,
  cross,
  exp,
  float,
  Fn,
  mix,
  normalize,
  positionGeometry,
  rotate,
  smoothstep,
  texture,
  uniform,
  varying,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { hazeShare, whiteLight } from "./air";
import { createPuffTexture } from "./puffTexture";
import { addNumbers, createQuads } from "./quads";
import { CLEAR_DAY } from "../sky/airOf";
import { asWorn } from "./sight";

const NUMBERS = 4;
/** Radians by where one begins: enough for two side by side to differ. */
const TURNS_BY_METER = 2.4;
/** What of its colour smoke has in this light: they are those of a clear day. */
const dayShare = whiteLight.div(vec3(...CLEAR_DAY.white));

/** What a kind of particle is like. It never changes once it is in the air. */
export type ParticleKind = {
  lifeSeconds: number;
  /** Across, as it begins, and what it gains each second */
  meters: number;
  growth: number;
  /** Of its speed, what the air takes each second */
  drag: number;
  /** Along its flight, for a tracer; none for a ball */
  lengthMeters: number;
  color: readonly [number, number, number];
  /** 1 gives light, 0 is smoke that hides what is behind */
  glow: number;
};

/**
 * All that burns, smokes or flies through the air and touches nothing. Each is
 * written once, as it begins, and the graphics card works out where it is
 * since: nothing is done for it at each frame, and they are all one draw.
 */
export class Particles extends Mesh<
  InstancedBufferGeometry,
  MeshBasicNodeMaterial
> {
  protected readonly _count: number;
  protected readonly _texture: DataTexture;
  protected readonly _eye = uniform(new Vector3());
  protected readonly _now = uniform(0);
  /** What began before is not to be seen any more */
  protected readonly _clearedAt = uniform(0);
  protected readonly _starts: InstancedBufferAttribute;
  protected readonly _flights: InstancedBufferAttribute;
  protected readonly _sizes: InstancedBufferAttribute;
  protected readonly _colors: InstancedBufferAttribute;
  protected readonly _written: readonly InstancedBufferAttribute[];
  protected _next = 0;

  constructor(count: number) {
    const geometry = createQuads(count);
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });

    super(geometry, material);
    this._count = count;
    this._texture = createPuffTexture();
    this._starts = addNumbers(geometry, "start", count);
    this._flights = addNumbers(geometry, "flight", count);
    this._sizes = addNumbers(geometry, "extent", count);
    this._colors = addNumbers(geometry, "tint", count);
    this._written = [this._starts, this._flights, this._sizes, this._colors];
    this.frustumCulled = false;
    this.renderOrder = 3;
    this._dress();
  }

  /**
   * Sets one off, over the oldest if there are too many.
   * @hot
   */
  emit(kind: ParticleKind, position: Vector3Like, velocity: Vector3Like): void {
    const at = this._next;
    const { color } = kind;

    this._next = (at + 1) % this._count;
    this._starts.setXYZW(
      at,
      position.x,
      position.y,
      position.z,
      this._now.value,
    );
    this._flights.setXYZW(
      at,
      velocity.x,
      velocity.y,
      velocity.z,
      kind.lifeSeconds,
    );
    this._sizes.setXYZW(
      at,
      kind.meters,
      kind.growth,
      kind.drag,
      kind.lengthMeters,
    );
    this._colors.setXYZW(at, color[0], color[1], color[2], kind.glow);
    for (const numbers of this._written) {
      numbers.addUpdateRange(at * NUMBERS, NUMBERS);
      numbers.needsUpdate = true;
    }
  }

  /** Has all that is in the air be gone. */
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
    this._texture.dispose();
  }

  protected _dress(): void {
    const start = attribute<"vec4">("start", "vec4");
    const flight = attribute<"vec4">("flight", "vec4");
    const extent = attribute<"vec4">("extent", "vec4");
    const tint = varying(attribute<"vec4">("tint", "vec4"));
    const age = this._now.sub(start.w);
    const share = age.div(flight.w);
    const corner = positionGeometry.xy;

    this.material.positionNode = Fn(() => {
      const isAlive = share
        .greaterThanEqual(0)
        .and(share.lessThan(1))
        .and(flight.w.greaterThan(0))
        .and(start.w.greaterThanEqual(this._clearedAt));
      // Slowed by the air, it comes to rest and does not turn back
      const drag = extent.z.max(1e-3);
      const travelled = exp(age.mul(drag).negate()).oneMinus().div(drag);
      const center = start.xyz
        .add(flight.xyz.mul(travelled))
        .sub(this._eye)
        .toVar();
      const radius = extent.x.add(extent.y.mul(age)).mul(0.5);
      const isLong = extent.w.greaterThan(0);
      const along = normalize(flight.xyz.add(vec3(0, 1e-4, 0)));
      // Its flat side to the camera, which is not at the jet in a replay
      const sight = normalize(center.sub(cameraPosition));
      const aside = normalize(cross(along, sight));
      const right = vec3(1, 0, 0).transformDirection(cameraWorldMatrix);
      const up = vec3(0, 1, 0).transformDirection(cameraWorldMatrix);
      const halfLength = extent.w.mul(0.5);
      const spread = isLong.select(
        along
          .mul(corner.x)
          .mul(halfLength)
          .add(aside.mul(corner.y).mul(radius)),
        right.mul(corner.x).add(up.mul(corner.y)).mul(radius),
      );

      return isAlive.select(center.add(spread), vec3(0, 1e6, 0));
    })();

    const spot = varying(corner);
    // Each has the one picture turned its own way, or a trail of them repeats
    const turn = start.x.add(start.y).add(start.z).mul(TURNS_BY_METER);
    const turned = varying(rotate(corner, turn));
    const left = varying(share.oneMinus());
    const soft = smoothstep(0, 1, spot.length().oneMinus());
    const puff = texture(this._texture, turned.mul(0.5).add(0.5)).x;
    const glow = tint.w;
    const thickness = mix(puff.mul(left).mul(0.8), soft.mul(soft), glow)
      .mul(left.mul(4).saturate())
      .mul(mix(hazeShare().oneMinus(), float(1), glow));

    this.material.colorNode = asWorn(
      tint.xyz.mul(mix(dayShare, vec3(1), glow)),
    ).mul(thickness);
    this.material.opacityNode = thickness.mul(glow.oneMinus());
  }
}
