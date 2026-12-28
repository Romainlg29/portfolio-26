import { type InstancedBufferGeometry, Mesh, Vector3 } from "three";
import {
  attribute,
  cross,
  length,
  mod,
  normalize,
  positionGeometry,
  smoothstep,
  uniform,
  varying,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import type { ShownJet } from "../combat/ShownFight";
import { hazeLight, whiteLight } from "../scene/air";
import { addNumbers, createQuads } from "../scene/quads";
import { createShares } from "../scene/random";
import { asWorn } from "../scene/sight";

const COUNT = 700;
/** They come again after so many metres, faded out by half of it. */
const PERIOD_METERS = 90;
/** Nearer than this one would be inside of the canopy. */
const CLOSEST_METERS = 9;
const CLEAR_METERS = 16;
const FALLS = new Vector3(0, -9, 0);
/** How long an eye takes a drop in for, which draws it out to a streak. */
const SEEN_SECONDS = 1 / 45;
const LONGEST_METERS = 7;
const HALF_WIDTH_METERS = 0.011;
const DENSITY = 0.42;

/**
 * The rain that goes by the canopy: streaks along the way that the air comes. It
 * falls in the world, and the jet flies through it.
 */
export class Rain extends Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial> {
  /** How far the jet has come through the rain, within one period */
  protected readonly _passed = uniform(new Vector3());
  /** A streak's own way, and how long it is */
  protected readonly _streak = uniform(new Vector3(0, 0, 1));
  protected readonly _strength = uniform(0);
  protected readonly _wind = new Vector3();

  constructor() {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    super(createQuads(COUNT), material);
    this.name = "Rain";
    this.frustumCulled = false;
    this.renderOrder = 4;
    this.visible = false;
    this._scatter();
    this._dress();
  }

  /**
   * @param jet What flies through it
   * @param strength How hard it rains, 0 to 1
   * @hot
   */
  follow(
    { velocity }: Pick<ShownJet, "velocity">,
    strength: number,
    seconds: number,
  ): void {
    this.visible = strength > 0;
    if (!this.visible) return;

    const { _wind: wind, _passed: passed } = this;

    wind.copy(velocity).sub(FALLS);
    passed.value.addScaledVector(wind, seconds);
    passed.value.set(
      passed.value.x % PERIOD_METERS,
      passed.value.y % PERIOD_METERS,
      passed.value.z % PERIOD_METERS,
    );
    this._streak.value
      .copy(wind)
      .multiplyScalar(SEEN_SECONDS / 2)
      .clampLength(0, LONGEST_METERS / 2);
    this._strength.value = strength;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  protected _scatter(): void {
    const places = addNumbers(this.geometry, "place", COUNT);
    const random = createShares(97);

    for (let i = 0; i < COUNT; i += 1) {
      places.setXYZW(
        i,
        random() * PERIOD_METERS,
        random() * PERIOD_METERS,
        random() * PERIOD_METERS,
        0.6 + 0.8 * random(),
      );
    }
  }

  protected _dress(): void {
    const place = attribute<"vec4">("place", "vec4");
    const half = PERIOD_METERS / 2;
    const center = mod(
      place.xyz.sub(this._passed).add(half),
      PERIOD_METERS,
    ).sub(half);
    const corner = positionGeometry.xy;
    const aside = normalize(
      cross(this._streak, center).add(vec3(1e-5, 1e-5, 0)),
    );
    const meters = varying(length(center));

    this.material.positionNode = center.add(this._streak.mul(corner.x)).add(
      aside
        .mul(corner.y)
        // Never so thin that it falls between two pixels
        .mul(length(center).mul(0.0007).max(HALF_WIDTH_METERS))
        .mul(place.w),
    );
    this.material.colorNode = asWorn(whiteLight.mul(0.8).add(hazeLight));
    this.material.opacityNode = varying(corner.x)
      .abs()
      .oneMinus()
      .mul(smoothstep(CLOSEST_METERS, CLEAR_METERS, meters))
      .mul(smoothstep(half * 0.5, half, meters).oneMinus())
      .mul(this._strength)
      .mul(DENSITY);
  }
}
