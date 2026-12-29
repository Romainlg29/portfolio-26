import { speedOfSound, standardAtmosphere } from "@aeronautic/core";
import {
  type Listening,
  sonicBoom,
  SoundPath,
  type SoundSource,
} from "@aeronautic/engine-sound/physics";
import { Quaternion, Vector3 } from "three";
import type { ShownJet } from "../combat/ShownFight";
import type { Boom } from "../sound/boom";

/** The jet, as its shock wave has it, with some fuel. */
const JET = {
  lengthMeters: 16.9,
  crossSectionSquareMeters: 4.7,
  massKilograms: 18_000,
};
const GRAVITY = 9.80665;

/** Whoever moves faster has not moved: the picture was cut. */
const CUT_METERS_PER_SECOND = 2500;
const LEAST_CUT_SECONDS = 1 / 30;
/** Two fronts that were made nearer to each other than this are one. */
const SAME_FRONT_SECONDS = 0.25;

const createSource = (): SoundSource => ({
  position: new Vector3(),
  velocity: new Vector3(),
  attitude: new Quaternion(),
  slot: 0,
});

const up = new Vector3();
const flown = new Vector3();

/**
 * Hears the shock wave of one jet as it goes by, by aeronautic: after the jet itself, as it
 * is no faster than sound. Whoever flies along with the jet hears none.
 *
 * All of it is in the frame of the air, which the wind carries over the ground.
 */
export class BoomEar {
  protected readonly _path = new SoundPath();
  protected readonly _now = createSource();
  /** The jet, as it made the front */
  protected readonly _front = createSource();
  protected readonly _drift = new Vector3();
  protected readonly _ear: Listening = {
    position: new Vector3(),
    timeSeconds: 0,
  };
  protected readonly _before: Listening = {
    position: new Vector3(),
    timeSeconds: 0,
  };
  protected _madeSeconds = -Infinity;
  protected _isNew = true;

  /** What is shown next is another moment, or another jet. */
  forget(): void {
    this._path.reset();
    this._drift.set(0, 0, 0);
    this._madeSeconds = -Infinity;
    this._isNew = true;
  }

  /**
   * @param ear Where it is heard, in the world
   * @param seconds What went by for what is shown
   * @returns The boom that goes by in this frame, if one does
   * @hot
   */
  follow(jet: ShownJet, ear: Vector3, seconds: number): Boom | null {
    if (!jet.isSeen) {
      if (!this._isNew) this.forget();

      return null;
    }
    if (seconds <= 0) return null;

    const { _ear, _before, _now: now, _drift: drift } = this;

    _before.position.copy(_ear.position);
    _before.timeSeconds = _ear.timeSeconds;
    drift.addScaledVector(jet.wind, seconds);
    _ear.position.subVectors(ear, drift);
    _ear.timeSeconds += seconds;
    now.position.subVectors(jet.position, drift);
    now.velocity.subVectors(jet.velocity, jet.wind);
    now.attitude.copy(jet.attitude);
    this._path.record(_ear.timeSeconds, now);

    const wasNew = this._isNew;

    this._isNew = false;

    return wasNew || this._isCut(seconds) ? null : this._meet(jet, seconds);
  }

  /** @hot */
  protected _isCut(seconds: number): boolean {
    return (
      this._before.position.distanceTo(this._ear.position) >
      CUT_METERS_PER_SECOND * Math.max(seconds, LEAST_CUT_SECONDS)
    );
  }

  /** @hot */
  protected _meet(jet: ShownJet, seconds: number): Boom | null {
    const { _ear, _before, _front: front } = this;
    const height = Math.max(jet.position.y, 0);
    const sound = speedOfSound(standardAtmosphere(height).temperatureKelvin);
    const delay = this._path.findFront(_before, _ear, sound, front);

    if (delay < 0) return null;

    const madeSeconds = _ear.timeSeconds - delay;
    const isSame =
      Math.abs(madeSeconds - this._madeSeconds) < SAME_FRONT_SECONDS;

    // Who flies along stays where they are in its cone
    flown
      .subVectors(_ear.position, _before.position)
      .divideScalar(seconds)
      .sub(front.velocity);
    if (isSame || flown.length() < sound / 2) return null;

    this._madeSeconds = madeSeconds;

    return this._boomOf(height, sound, jet.loadFactor);
  }

  protected _boomOf(
    height: number,
    sound: number,
    loadFactor: number,
  ): Boom | null {
    const { position, velocity, attitude } = this._front;
    const from = new Vector3().subVectors(position, this._ear.position);
    const meters = Math.max(from.length(), 1);
    const heard = standardAtmosphere(Math.max(height - from.y, 0));
    const along = Math.sqrt(Math.max(1 - (from.y / meters) ** 2, 0));
    const bends = speedOfSound(heard.temperatureKelvin) / sound;

    // The warmer air below bends it back up before it is down
    if (from.y > 0 && along * bends > 1) return null;

    const mach = velocity.length() / sound;
    const above = up.set(0, 1, 0).applyQuaternion(attitude).dot(from) / meters;
    const { overpressurePascals } = sonicBoom(JET, {
      mach,
      pressurePascals: standardAtmosphere(height).pressurePascals,
      soundMetersPerSecond: sound,
      heardPressurePascals: heard.pressurePascals,
      // It leaves at right angles to the cone
      missMeters: meters * Math.sqrt(Math.max(1 - 1 / mach ** 2, 0)),
      liftNewtons: JET.massKilograms * GRAVITY * loadFactor * above,
    });

    return overpressurePascals > 0
      ? { from, pascals: overpressurePascals }
      : null;
  }
}
