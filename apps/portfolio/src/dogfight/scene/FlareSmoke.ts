import {
  MISSILE_PROPELLANT,
  type MissileMotorSettings,
  MissileSmoke,
} from "@aeronautic/contrails";
import type { Countermeasures } from "@aeronautic/countermeasures";
import type { Flight } from "@aeronautic/core";
import { Group, Object3D, Vector3 } from "three";
import type { Who } from "../combat/seats";
import { jetOf, type ShownFight } from "../combat/ShownFight";
import type { Theatre } from "../replay/Theatre";
import { solidScene } from "../clouds/solidScene";
import { drawsSmoke } from "../vr/wornDetail";
import { testDepth } from "./testDepth";
import { keepLit } from "./AirLight";
import type { Amounts } from "./amounts";

type Flare = Countermeasures["_burning"][number];

type Shown = Pick<Theatre, "shown" | "passedSeconds" | "pace">;

type Burning = {
  /** Where its smoke leaves, in the air it is left in */
  nozzle: Object3D;
  trail: ReturnType<MissileSmoke["addMotor"]>;
  /** How far in `WANING` it is */
  stage: number;
};

/**
 * The air behind a jet is stirred, more than a clear day's is: the smoke of
 * a salvo is one cloud some seconds later.
 */
const TURBULENCE = 0.06;
const SMOKE_SECONDS = 20;

/**
 * What a flare's flame is as wide as, and the push of the air on it: hundreds of
 * newtons as it is let go, and few once it is slow.
 */
const FLAME_METERS = 0.5;
const DRAG_NEWTONS = 120;
/** Mostly magnesia, which is white, with some soot */
const ALBEDO = 0.93;
/**
 * What is left of the smoke from those shares of its burning on, as its grain
 * burns away: a trail that stopped at its fullest would have a blunt end.
 */
const WANING = [
  [0, 1],
  [0.7, 0.65],
  [0.8, 0.35],
  [0.9, 0.12],
] as const;

/** What aeronautic is to be told of a flare: a motor that burns what it does. */
const burnOf = (
  { flare, burnTimeSeconds }: Countermeasures,
  stage: number,
): MissileMotorSettings => ({
  propellant: {
    ...MISSILE_PROPELLANT.minimumSmoke,
    smokeYield: flare.smokeYield,
    smokeExtinctionSquareMetersPerKilogram:
      flare.smokeExtinctionSquareMetersPerKilogram,
    smokeAlbedo: ALBEDO,
  },
  propellantKilograms: flare.massKilograms * WANING[stage]![1],
  burnSeconds: burnTimeSeconds,
  thrustNewtons: DRAG_NEWTONS,
  nozzleDiameterMeters: FLAME_METERS,
});

/**
 * The smoke that a jet's flares leave, in the puffs that aeronautic draws the
 * smoke of missiles with: what it draws behind flares is a smooth ribbon each,
 * which by day looks like a rope. The ribbons are left for a headset that has no
 * time for the puffs.
 *
 * The visitor's jet is always at the middle, so the air goes by: this is it.
 */
export class FlareSmoke extends Group {
  protected readonly _smoke: MissileSmoke;
  protected readonly _stopLight: () => void;
  protected readonly _burning = new Map<Flare, Burning>();
  /** Where the jet was in the frame before, which its flares are told from */
  protected readonly _lastPosition = new Vector3();

  /** @param flight The air they burn in */
  constructor(quality: Amounts["flareSmoke"], flight: Flight) {
    super();
    this._smoke = new MissileSmoke({
      object: this,
      quality,
      flight,
      backdrop: solidScene,
      turbulenceSquareMetersPerCubicSecond: TURBULENCE,
      smokeSeconds: SMOKE_SECONDS,
    });
    this._stopLight = keepLit(this._smoke);
    this._smoke.mesh.visible = false;
  }

  /** To be in the scene beside this. */
  get mesh(): MissileSmoke["mesh"] {
    return this._smoke.mesh;
  }

  /**
   * @param flares The flares, as they were in the frame before
   * @param who Whose they are
   * @param theatre What is shown, and what went by in it since
   * @hot
   */
  follow(
    flares: Countermeasures,
    who: Who,
    { shown, passedSeconds, pace }: Shown,
  ): void {
    this._smokeOn(flares, shown.own, passedSeconds, pace);
    this._lastPosition.copy(jetOf(shown, who).position);
  }

  /** All smoke is gone at once: what is shown next is another moment. */
  clearSmoke(): void {
    for (const { nozzle } of this._burning.values()) this.remove(nozzle);
    this._burning.clear();
    this._smoke.clear();
  }

  /** Frees the graphics card of it. */
  free(): void {
    this._stopLight();
    this._smoke.dispose();
  }

  /** @hot */
  protected _smokeOn(
    flares: Countermeasures,
    own: ShownFight["own"],
    seconds: number,
    pace: number,
  ): void {
    const hasPuffs = drawsSmoke();

    this.position.copy(own.position).negate();
    this._smoke.timeScale = pace;
    flares.smoke.visible = !hasPuffs;
    if (!hasPuffs) {
      if (this._smoke.trails.length > 0) this.clearSmoke();
      this.mesh.visible = false;

      return;
    }

    for (const flare of this._burning.keys()) {
      if (!flares._burning.includes(flare)) this._putOut(flare);
    }
    for (const flare of flares._burning) {
      // It lights a moment after it is let go
      if (flare.light.radiusMeters <= 0) continue;

      const burning = this._burning.get(flare) ?? this._light(flares, flare);

      this._wane(flares, flare, burning);
      burning.nozzle.position
        .addVectors(this._lastPosition, flare.position)
        .addScaledVector(flare.velocity, seconds);
    }
    this.mesh.visible = this._smoke.trails.length > 0;
    testDepth(this.mesh);
  }

  protected _light(flares: Countermeasures, flare: Flare): Burning {
    const nozzle = new Object3D();
    const burning = {
      nozzle,
      trail: this._smoke.addMotor(nozzle, burnOf(flares, 0)),
      stage: 0,
    };

    this.add(nozzle);
    this._burning.set(flare, burning);

    return burning;
  }

  /** @hot */
  protected _wane(
    flares: Countermeasures,
    { ageSeconds }: Flare,
    burning: Burning,
  ): void {
    const next = WANING[burning.stage + 1];

    if (!next || ageSeconds < next[0] * flares.burnTimeSeconds) return;

    burning.stage += 1;
    burning.trail.setSettings(burnOf(flares, burning.stage));
  }

  protected _putOut(flare: Flare): void {
    const { nozzle, trail } = this._burning.get(flare)!;

    trail.cut();
    this.remove(nozzle);
    this._burning.delete(flare);
  }
}
