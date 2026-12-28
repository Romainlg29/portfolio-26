import {
  MISSILE_PROPELLANT,
  type MissileMotorSettings,
  MissileSmoke,
} from "@aeronautic/contrails";
import type { Countermeasures } from "@aeronautic/countermeasures";
import type { Flight } from "@aeronautic/core";
import { Group, Object3D, Vector3 } from "three";
import type { ShownFight } from "../combat/ShownFight";
import type { Theatre } from "../replay/Theatre";
import { isInVr } from "../vr/useVr";
import { airLight } from "./AirLight";
import type { Amounts } from "./amounts";

type Flare = Countermeasures["_burning"][number];

type Shown = Pick<Theatre, "shown" | "passedSeconds" | "pace">;

type Burning = {
  /** Where its smoke leaves, in the air it is left in */
  nozzle: Object3D;
  trail: ReturnType<MissileSmoke["addMotor"]>;
};

/**
 * The air behind a jet is stirred, more than a clear day's is: the smoke of
 * a salvo is one cloud some seconds later.
 */
const TURBULENCE = 0.004;
const SMOKE_SECONDS = 25;

/** What a flare's flame is as wide as, and the mean push of the air on it. */
const FLAME_METERS = 0.5;
const DRAG_NEWTONS = 30;
/** Mostly magnesia, which is white, with some soot */
const ALBEDO = 0.93;

/** What aeronautic is to be told of a flare: a motor that burns what it does. */
const burnOf = ({
  flare,
  burnTimeSeconds,
}: Countermeasures): MissileMotorSettings => ({
  propellant: {
    ...MISSILE_PROPELLANT.minimumSmoke,
    smokeYield: flare.smokeYield,
    smokeExtinctionSquareMetersPerKilogram:
      flare.smokeExtinctionSquareMetersPerKilogram,
    smokeAlbedo: ALBEDO,
  },
  propellantKilograms: flare.massKilograms,
  burnSeconds: burnTimeSeconds,
  thrustNewtons: DRAG_NEWTONS,
  nozzleDiameterMeters: FLAME_METERS,
});

/**
 * The smoke that a jet's flares leave, in the puffs that aeronautic draws the
 * smoke of missiles with: what it draws behind flares is a smooth ribbon each,
 * which by day looks like a rope. The ribbons are left for a headset,
 * which has no depth that the puffs could be hidden by (`fitHeadset`).
 *
 * The visitor's jet is always at the middle, so the air goes by: this is it.
 */
export class FlareSmoke extends Group {
  protected readonly _smoke: MissileSmoke;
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
      turbulenceSquareMetersPerCubicSecond: TURBULENCE,
      smokeSeconds: SMOKE_SECONDS,
      ...airLight,
    });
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
    who: "own" | "foe",
    { shown, passedSeconds, pace }: Shown,
  ): void {
    this._smokeOn(flares, shown.own, passedSeconds, pace);
    this._lastPosition.copy(shown[who].position);
  }

  /** All smoke is gone at once: what is shown next is another moment. */
  clearSmoke(): void {
    for (const { nozzle } of this._burning.values()) this.remove(nozzle);
    this._burning.clear();
    this._smoke.clear();
  }

  /** Frees the graphics card of it. */
  free(): void {
    this._smoke.dispose();
  }

  /** @hot */
  protected _smokeOn(
    flares: Countermeasures,
    own: ShownFight["own"],
    seconds: number,
    pace: number,
  ): void {
    const hasPuffs = !isInVr();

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

      const { nozzle } = this._burning.get(flare) ?? this._light(flares, flare);

      nozzle.position
        .addVectors(this._lastPosition, flare.position)
        .addScaledVector(flare.velocity, seconds);
    }
    this.mesh.visible = this._smoke.trails.length > 0;
  }

  protected _light(flares: Countermeasures, flare: Flare): Burning {
    const nozzle = new Object3D();
    const burning = {
      nozzle,
      trail: this._smoke.addMotor(nozzle, burnOf(flares)),
    };

    this.add(nozzle);
    this._burning.set(flare, burning);

    return burning;
  }

  protected _putOut(flare: Flare): void {
    const { nozzle, trail } = this._burning.get(flare)!;

    trail.cut();
    this.remove(nozzle);
    this._burning.delete(flare);
  }
}
