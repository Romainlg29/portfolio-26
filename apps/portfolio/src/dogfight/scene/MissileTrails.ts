import { type MissileMotorSettings, MissileSmoke } from "@aeronautic/contrails";
import type { Flight } from "@aeronautic/core";
import { Group, Object3D } from "three";
import type { ShownFight, ShownMissile } from "../combat/ShownFight";
import { solidScene } from "../clouds/solidScene";
import { drawsSmoke } from "../vr/wornDetail";
import { testDepth } from "./testDepth";
import { keepLit } from "./AirLight";
import type { Amounts } from "./amounts";
import { MISSILES } from "./MissileBodies";
import { motorOf } from "./motorBurn";

/**
 * How much the air stirs what is left in it: as on a day with sun on the land. By
 * itself it is as calm as up where airliners fly, and old smoke stays a thread.
 */
const TURBULENCE = 0.03;

/**
 * How far behind the nozzle its smoke is thick enough to be seen: until there
 * the flame is, which would be lost in it.
 */
const FLAME_METERS = 3;

type Burning = {
  /** Where its smoke leaves, in the air it is left in */
  nozzle: Object3D;
  trail: ReturnType<MissileSmoke["addMotor"]>;
  settings: MissileMotorSettings;
  seconds: number;
};

/**
 * The smoke that missiles leave where they flew, by aeronautic. A trail begins and
 * ends with its missile's motor, and stays in the air when the missile is gone.
 *
 * The visitor's jet is always at the middle, so the air goes by: this is it.
 */
export class MissileTrails extends Group {
  protected readonly _smoke: MissileSmoke;
  protected readonly _stopLight: () => void;
  protected readonly _burning = new Map<number, Burning>();

  /** @param flight The air they fly in */
  constructor(
    { missiles, puffs, seconds }: Amounts["missileSmoke"],
    flight: Flight,
  ) {
    super();
    this._smoke = new MissileSmoke({
      object: this,
      quality: { missiles, puffs },
      smokeSeconds: seconds,
      turbulenceSquareMetersPerCubicSecond: TURBULENCE,
      flight,
      backdrop: solidScene,
    });
    this._stopLight = keepLit(this._smoke);
    this._smoke.mesh.visible = false;
  }

  /** To be in the scene beside this. */
  get mesh(): MissileSmoke["mesh"] {
    return this._smoke.mesh;
  }

  /**
   * @param shown What is in the air
   * @param seconds What went by for what is shown
   * @param pace How fast time goes by in it
   * @hot
   */
  follow({ missiles, own }: ShownFight, seconds: number, pace: number): void {
    this.position.copy(own.position).negate();
    this._smoke.timeScale = pace;
    // A headset may have no time for it: there `Effects` has puffs
    if (!drawsSmoke()) {
      if (this._smoke.trails.length > 0) this.clearSmoke();
      this.mesh.visible = false;

      return;
    }

    for (const id of this._burning.keys()) {
      if (missiles.get(id)?.isBurning !== true) this._putOut(id);
    }
    for (const id of missiles.keys()) {
      const missile = missiles.get(id)!;

      if (missile.isBurning) this._burn(id, missile, seconds);
    }
    this.mesh.visible = this._smoke.trails.length > 0;
    testDepth(this.mesh);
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
  protected _burn(id: number, missile: ShownMissile, seconds: number): void {
    const { follower, kind } = missile;
    const burning = this._burning.get(id) ?? this._light(id, missile);
    const { nozzle, trail } = burning;

    nozzle.position
      .copy(follower.velocity)
      .setLength(-MISSILES[kind].tailMeters - FLAME_METERS)
      .add(follower.position);
    burning.seconds += seconds;

    const settings = motorOf(kind, burning.seconds);

    if (settings === burning.settings) return;

    burning.settings = settings;
    trail.setSettings(settings);
  }

  protected _light(id: number, { kind }: ShownMissile): Burning {
    const nozzle = new Object3D();
    const settings = motorOf(kind, 0);
    const burning = {
      nozzle,
      settings,
      trail: this._smoke.addMotor(nozzle, settings),
      seconds: 0,
    };

    this.add(nozzle);
    this._burning.set(id, burning);

    return burning;
  }

  protected _putOut(id: number): void {
    const { nozzle, trail } = this._burning.get(id)!;

    trail.cut();
    this.remove(nozzle);
    this._burning.delete(id);
  }
}
