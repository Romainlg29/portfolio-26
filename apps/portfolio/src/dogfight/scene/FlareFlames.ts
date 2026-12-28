import type { Countermeasures } from "@aeronautic/countermeasures";
import {
  AdditiveBlending,
  type InstancedBufferAttribute,
  type InstancedBufferGeometry,
  MathUtils,
  Mesh,
  Vector3,
} from "three";
import {
  attribute,
  cameraPosition,
  cross,
  exp,
  Fn,
  max,
  mix,
  normalize,
  positionGeometry,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { hazeOver } from "./air";
import { addNumbers, createQuads } from "./quads";

type Flare = Countermeasures["_burning"][number];

/**
 * How long the air takes to carry off what burns: it is drawn out to some
 * metres right behind a jet, and to a ball once the flare is slow.
 */
const DRAWN_OUT_SECONDS = 0.035;
/** Of the grain's own light, how wide the fire round it is */
const WIDENS = 1.3;
/** It flares up, and burns down, over so long */
const LIGHTS_SECONDS = 0.08;
const DIES_SECONDS = 0.5;
/** Half as wide as it is at least, in radians: finer than that, it would twinkle */
const LEAST_RADIANS = 0.0008;
/** How much of its width is left at its tip */
const TIP = 0.55;
/** How far out it is drawn, in its own widths: there is nothing of it past that */
const REACH = 2.6;
/** White where it is hottest, and orange where it cools */
const HOT = vec3(13, 9, 5);
const COOL = vec3(3, 0.85, 0.12);
/** Over its smoke, which begins in it */
const RENDER_ORDER = 2;

const origin = new Vector3();
const back = new Vector3();

/** Unsteady, as fire is: by its age, so that it is alike in every replay. */
const flicker = (ageSeconds: number): number =>
  1 +
  0.14 * Math.sin(ageSeconds * 71) +
  0.1 * Math.sin(ageSeconds * 113 + 1.7) +
  0.06 * Math.sin(ageSeconds * 191 + 0.6);

/**
 * The fire of burning flares: a white hot head, and the flame that the air draws out
 * of it, soft at its edges and thinner to its tip. It is in place of aeronautic's
 * own (`Countermeasures.trail`), a flat strip some forty metres long that ends bluntly.
 *
 * In the scene itself, whose middle the visitor's jet is.
 */
export class FlareFlames extends Mesh<
  InstancedBufferGeometry,
  MeshBasicNodeMaterial
> {
  /** Where each burns, and how wide: nothing with 0 */
  protected readonly _heads: InstancedBufferAttribute;
  /** From there to its flame's tip */
  protected readonly _tails: InstancedBufferAttribute;
  protected _flares: Countermeasures | null = null;

  /** @param count How many may burn at once */
  constructor(count: number) {
    const geometry = createQuads(count);

    super(
      geometry,
      new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: AdditiveBlending,
      }),
    );
    this._heads = addNumbers(geometry, "head", count);
    this._tails = addNumbers(geometry, "tail", count);
    // One is always drawn, if only as nothing, to have its shader made in time
    geometry.instanceCount = 1;
    this.name = "FlareFlames";
    this.frustumCulled = false;
    this.renderOrder = RENDER_ORDER;
    // By then aeronautic has moved them for this frame: its chaff, which is drawn
    // before this, does so
    this.onBeforeRender = () => this._lay();
    this._dress();
  }

  /**
   * @param flares Those whose fire it is
   * @hot
   */
  follow(flares: Countermeasures): void {
    this._flares = flares;
    flares.trail.visible = false;
  }

  /** Frees the graphics card of it. */
  free(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  /** @hot */
  protected _lay(): void {
    if (!this._flares) return;

    const { _burning: burning, group } = this._flares;
    const count = Math.min(burning.length, this._heads.count);

    if (count === 0 && this._heads.getW(0) === 0) return;

    origin.setFromMatrixPosition(group.matrixWorld);
    for (let i = 0; i < count; i += 1) {
      this._layOne(i, burning[i]!, this._flares);
    }
    if (count === 0) this._heads.setW(0, 0);
    this.geometry.instanceCount = Math.max(count, 1);
    this._heads.needsUpdate = true;
    this._tails.needsUpdate = true;
  }

  /** @hot */
  protected _layOne(
    index: number,
    { position, velocity, ageSeconds, light }: Flare,
    { flare, burnTimeSeconds }: Countermeasures,
  ): void {
    const litSeconds = ageSeconds - flare.ignitionDelaySeconds;
    const strength =
      MathUtils.smoothstep(litSeconds, 0, LIGHTS_SECONDS) *
      MathUtils.smoothstep(burnTimeSeconds - litSeconds, 0, DIES_SECONDS);

    back
      .copy(velocity)
      .multiplyScalar(-DRAWN_OUT_SECONDS * strength * flicker(ageSeconds));
    this._heads.setXYZW(
      index,
      origin.x + position.x,
      origin.y + position.y,
      origin.z + position.z,
      light.radiusMeters * WIDENS * strength,
    );
    this._tails.setXYZW(index, back.x, back.y, back.z, 0);
  }

  protected _dress(): void {
    const head = attribute<"vec4">("head", "vec4");
    const tail = attribute<"vec4">("tail", "vec4").xyz;
    const corner = positionGeometry.xy;
    const toEye = cameraPosition.sub(head.xyz);
    const away = toEye.length();
    const toward = toEye.div(away);
    const width = max(head.w, away.mul(LEAST_RADIANS));
    // As long as it looks from here: none from right behind it
    const seen = tail.sub(toward.mul(tail.dot(toward)));
    const length = seen.length();
    const along = length
      .greaterThan(1e-3)
      .select(
        seen.div(max(length, 1e-3)),
        normalize(cross(toward, vec3(0.01, 1, 0.02))),
      );
    const reach = width.mul(REACH);
    const share = corner.x.mul(0.5).add(0.5);

    this.material.positionNode = Fn(() => {
      const place = head.xyz
        .add(tail.mul(share))
        .add(along.mul(corner.x.mul(reach)))
        .add(cross(toward, along).mul(corner.y.mul(reach)));

      return head.w.greaterThan(0).select(place, vec3(0, 1e6, 0));
    })();

    // All in its own widths, from its head
    const spot = varying(
      vec2(
        share.mul(length.div(width)).add(corner.x.mul(REACH)),
        corner.y.mul(REACH),
      ),
    );
    const tip = varying(length.div(width));
    const behind = spot.x.div(max(tip, 1)).clamp(0, 1);
    const across = spot.y.div(mix(1, TIP, behind));
    const before = spot.x.min(0);
    const past = max(spot.x.sub(tip), 0);
    const off = across.mul(across).add(before.mul(before)).add(past.mul(past));
    const left = behind.oneMinus();
    const fire = exp(off.mul(-1.6)).mul(left.mul(left));
    const heat = exp(off.mul(-1.2)).mul(left.pow(4));

    this.material.colorNode = mix(COOL, HOT, heat)
      .mul(fire)
      .mul(varying(hazeOver(away).oneMinus()));
  }
}
