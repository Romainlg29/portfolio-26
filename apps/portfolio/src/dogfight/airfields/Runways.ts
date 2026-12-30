import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  type Vector3,
} from "three";
import type { GroundShade } from "../ground/GroundMaterial";
import type { Sky } from "../net/messages";
import { isDark, isStormy } from "../sky/airOf";
import type { GroundHeight } from "../combat/wreckOf";
import { type Airfield, layOut, lengthMeters } from "./airfields";
import { createDigits } from "./digits";
import { FixtureMaterial } from "./FixtureMaterial";
import { Fixtures } from "./Fixtures";
import { placeFieldLamps, placeLamps } from "./lamps";
import { createPavementDepth, PavementMaterial } from "./PavementMaterial";
import { createPavement } from "./pavementShape";
import { placesOf } from "./places";
import { RunwayLights } from "./RunwayLights";
import { RunwayMaterial } from "./RunwayMaterial";

/** After the ground that it lies on, and before the sea. */
const RENDER_ORDER = 0.45;
const DEPTH_ORDER = 0.46;
/** What stands on it is drawn before the ground, which it hides. */
const FIXTURES_ORDER = 0.35;
/** What is paved beside it, and past its ends. */
const SHOULDER_METERS = 7;
const PAST_METERS = 40;
/** Farther than this there is nothing to be seen of one, or of its lamps. */
const SEEN_METERS = 40_000;
const LIT_METERS = 25_000;
const PAVED_SEEN_METERS = 14_000;
const FIXTURES_SEEN_METERS = 9000;
/**
 * How much nearer than it is it is drawn, which nobody can tell: the land is coarser
 * from afar, and would stick out of it.
 */
const NEARER = { least: 0.0006, most: 0.02, fromMeters: 500, toMeters: 6000 };
/** How much of that way is left for the lamps. */
const LAMPS_NEARER = 0.998;
/** Of their light by night. The lamps that show the slope are seen by day too. */
const BY_DAY = 0.45;
const IN_STORM = 0.8;

/** A strip along the runway, which says by its corners where on it they are. */
const createStrip = (field: Airfield): BufferGeometry => {
  const { long, half, placeAt } = layOut(field);
  const wide = half + SHOULDER_METERS;
  const [one, other] = field.ends;
  const places: number[] = [];
  const spots: number[] = [];

  for (const [along, aside] of [
    [-PAST_METERS, -wide],
    [-PAST_METERS, wide],
    [long + PAST_METERS, wide],
    [long + PAST_METERS, -wide],
  ] as const) {
    places.push(...placeAt(along, aside).toArray());
    spots.push(along, aside);
  }

  const geometry = new BufferGeometry();
  const numbers = [...one.runway, ...other.runway].map(Number);
  const forEach = (values: readonly number[]): Float32Array =>
    new Float32Array([...values, ...values, ...values, ...values]);

  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(places), 3),
  );
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(spots), 2));
  geometry.setAttribute(
    "size",
    new BufferAttribute(forEach([long, half * 2]), 2),
  );
  geometry.setAttribute("numbers", new BufferAttribute(forEach(numbers), 4));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);

  return geometry;
};

/** One of them, and how it goes by under the eye. */
type Shown = {
  middle: Vector3;
  strip: Mesh;
  lights: RunwayLights;
  /** What is round it, where that is known */
  beside: { pavement: Mesh; fixtures: Fixtures } | null;
};

/** What the runways are made with. */
export type RunwaysOptions = {
  /** How all of the island is lit */
  shade: GroundShade;
  /** How far apart the lamps of an edge are */
  lampMeters: number;
  heightAt: GroundHeight;
};

/**
 * The runways of the island and their lamps. Each is a single square, so a phone
 * has them too: what a shader paints on it is as sharp as the picture is.
 */
export class Runways extends Group {
  protected readonly _shown: readonly Shown[];
  protected readonly _digits = createDigits();
  protected readonly _material: RunwayMaterial;
  protected readonly _pavementMaterial: PavementMaterial;
  protected readonly _pavementDepth = createPavementDepth();
  protected readonly _fixtureMaterial: FixtureMaterial;

  constructor(airfields: readonly Airfield[], options: RunwaysOptions) {
    super();
    this.name = "Runways";
    this._material = new RunwayMaterial(this._digits, options.shade);
    this._pavementMaterial = new PavementMaterial(options.shade);
    this._fixtureMaterial = new FixtureMaterial(options.shade);
    this._shown = airfields.map((field) => {
      const strip = new Mesh(createStrip(field), this._material);
      const lights = this._light(field, options);

      strip.renderOrder = RENDER_ORDER;
      strip.frustumCulled = false;
      this.add(strip, lights);

      return {
        middle: layOut(field).middle,
        strip,
        lights,
        beside: this._surround(field, options.heightAt),
      };
    });
  }

  /**
   * @param eye The middle of the scene, in the world
   * @param camera From where they are looked at, in the scene
   * @param wind How the air moves, metres a second
   * @hot
   */
  follow(eye: Vector3, camera: Vector3, sky: Sky, wind: Vector3): void {
    const strength = isDark(sky) ? 1 : isStormy(sky) ? IN_STORM : BY_DAY;

    for (const { middle, strip, lights, beside } of this._shown) {
      const { position } = strip;

      position.subVectors(middle, eye);

      const away = position.distanceTo(camera);

      lights.visible = away < LIT_METERS;
      strip.visible = away < SEEN_METERS;
      lights.shine(strength);

      const share = Math.min(
        Math.max(
          (away - NEARER.fromMeters) / (NEARER.toMeters - NEARER.fromMeters),
          0,
        ),
        1,
      );
      const size = 1 - NEARER.least - (NEARER.most - NEARER.least) * share;

      // Smaller and nearer by as much, it looks the same
      strip.scale.setScalar(size);
      position.lerp(camera, 1 - size);
      // A hair nearer yet, for the strip not to hide the lamps on it
      lights.scale.setScalar(size * LAMPS_NEARER);
      lights.position.copy(position).lerp(camera, 1 - LAMPS_NEARER);
      if (!beside) continue;

      const { pavement, fixtures } = beside;

      pavement.visible = away < PAVED_SEEN_METERS;
      pavement.position.copy(position);
      pavement.scale.setScalar(size);
      fixtures.visible = away < FIXTURES_SEEN_METERS;
      fixtures.position.subVectors(middle, eye);
      if (fixtures.visible) fixtures.blow(wind);
    }
  }

  free(): void {
    for (const { strip, lights, beside } of this._shown) {
      strip.geometry.dispose();
      lights.free();
      beside?.pavement.geometry.dispose();
      beside?.fixtures.free();
    }
    this._material.dispose();
    this._pavementMaterial.dispose();
    this._pavementDepth.dispose();
    this._fixtureMaterial.dispose();
    this._digits.dispose();
  }

  protected _light(
    field: Airfield,
    { lampMeters, heightAt }: RunwaysOptions,
  ): RunwayLights {
    const places = placesOf(field.name);

    return new RunwayLights(
      [
        ...placeLamps(field, lampMeters),
        ...(places ? placeFieldLamps(field, places, heightAt) : []),
      ],
      lengthMeters(field),
    );
  }

  /** Lays out what is round a runway, and puts there what stands about it. */
  protected _surround(
    field: Airfield,
    heightAt: GroundHeight,
  ): Shown["beside"] {
    const places = placesOf(field.name);

    if (!places) return null;

    const strip = { wide: SHOULDER_METERS, past: PAST_METERS };
    const pavement = new Mesh(
      createPavement(field, places, strip),
      this._pavementMaterial,
    );
    const fixtures = new Fixtures(field, places, {
      material: this._fixtureMaterial,
      heightAt,
    });

    const depth = new Mesh(pavement.geometry, this._pavementDepth);

    pavement.renderOrder = RENDER_ORDER;
    pavement.frustumCulled = false;
    depth.renderOrder = DEPTH_ORDER;
    depth.frustumCulled = false;
    pavement.add(depth);
    fixtures.traverse((part) => {
      part.renderOrder = FIXTURES_ORDER;
    });
    this.add(pavement, fixtures);

    return { pavement, fixtures };
  }
}
