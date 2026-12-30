import { Quaternion, Vector3, Vector4 } from "three";
import type { JetSystems } from "@/jet/cockpit/jetSwitches";
import type { View } from "../net/messages";
import { Correction } from "./Correction";
import { type Controls, NUMBER, type Rules } from "./Rules";

export const STEP_SECONDS = 1 / 60;
/** Over two seconds without a word from the server: more would only stray. */
const KEPT_CONTROLS = 128;

/** How the jet goes along while there is no fight. */
const CRUISE_SPEED = 230;
const CRUISE_THROTTLE = 0.7;
const CRUISE_METERS = 3100;
/** Over the ground, and over what it comes to in some seconds. */
const LOWEST_CRUISE_METERS = 500;
const CRUISE_LOOKS_AHEAD_SECONDS = [0, 4, 8, 12];
/** It turns, so as never to leave the land behind. */
const CRUISE_TURN_METERS = 13_000;
const CRUISE_BANK = Math.atan(CRUISE_SPEED ** 2 / (CRUISE_TURN_METERS * 9.81));
const LEVELS_SECONDS = 1.6;

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, -1);
const bank = new Quaternion().setFromAxisAngle(AHEAD, CRUISE_BANK);
const level = new Quaternion();
const positionBefore = new Vector3();
const attitudeBefore = new Quaternion();
const positionNow = new Vector3();
const attitudeNow = new Quaternion();

const noControls = (): Controls => ({
  pitch: 0,
  roll: 0,
  yaw: 0,
  throttle: 0,
  airbrake: 0,
  isFiring: false,
  isLimiterOff: false,
  switches: 0,
});

/**
 * The visitor's jet, which answers at once: it flies ahead of the server by
 * the same rules. Each word from the server puts it right, and what the pilot
 * has done since is flown again from there.
 */
export class OwnJet {
  /** Where it is shown, between two steps */
  readonly position = new Vector3(0, CRUISE_METERS, 0);
  readonly attitude = new Quaternion();
  readonly velocity = new Vector3(0, 0, -CRUISE_SPEED);
  readonly rates = new Vector3();
  throttle = CRUISE_THROTTLE;
  loadFactor = 1;
  angleOfAttackRadians = 0;
  /** Elevons as they pitch and as they roll, split rudders, air brake */
  readonly surfaces = new Vector4();
  fuelKilograms = 0;
  /** What the switches have come to: engines, turbine, gear and ice */
  readonly systems: JetSystems = {
    engines: [1, 1],
    auxiliary: 0,
    gear: 0,
    ice: 0,
    bay: 0,
    gearWholeness: 1,
    bayWholeness: 1,
    legs: [1, 1, 1],
    tyres: [1, 1, 1],
  };
  /** What is left of the pilot, from 1, rested, to 0, spent by pulling hard */
  stamina = 1;

  protected readonly _rules: Rules;
  protected readonly _correction = new Correction();
  /** Of the last steps, each at its number modulo their count */
  protected readonly _kept = Array.from({ length: KEPT_CONTROLS }, noControls);
  protected readonly _positions = [new Vector3(), new Vector3()] as const;
  protected readonly _attitudes = [new Quaternion(), new Quaternion()] as const;
  protected _number = 0;
  protected _isFlying = false;
  protected _share = 0;

  constructor(rules: Rules) {
    this._rules = rules;
  }

  /** Whether the pilot has fainted: nobody flies then. */
  get isPilotOut(): boolean {
    return this.stamina < 0;
  }

  /** The number of the last controls that were flown. */
  get number(): number {
    return this._number;
  }

  /** Goes to where the next view says, at once. */
  reset(): void {
    this._isFlying = false;
    this._correction.reset();
  }

  /**
   * Flies one step by what the pilot holds. Returns its number.
   * @hot
   */
  step(controls: Readonly<Controls>): number {
    this._number += 1;
    Object.assign(this._kept[this._number % KEPT_CONTROLS]!, controls);
    if (this._isFlying) this._fly(controls);

    return this._number;
  }

  /** Puts it right by what the server knows. */
  correct(
    view: Pick<View, "phase" | "you" | "step" | "sky" | "windSeed">,
  ): void {
    const { phase, you } = view;
    const wasFlying = this._isFlying;

    // Where it would have been shown, had there been no word of it
    this._between(positionBefore, this._share);
    this._turned(attitudeBefore, this._share);
    this._correction.apply(positionBefore, attitudeBefore);
    this._write(you);
    this._rules.putInAir(view, view.step);
    this._isFlying = phase === "live";
    if (wasFlying) this._shift();
    this._read(1);
    if (!wasFlying) this._read(0);

    if (this._isFlying) {
      const first = Math.max(
        you.acknowledged + 1,
        this._number - KEPT_CONTROLS + 1,
      );

      for (let number = first; number <= this._number; number += 1) {
        this._fly(this._kept[number % KEPT_CONTROLS]!);
      }
    }
    if (wasFlying) {
      this._correction.take(
        positionBefore,
        attitudeBefore,
        this._between(positionNow, this._share),
        this._turned(attitudeNow, this._share),
      );
    }
  }

  /**
   * Works out where to show it.
   * @param share Of the step that is under way
   * @hot
   */
  show(share: number, seconds: number): void {
    this._share = share;
    this._correction.fade(seconds);
    this._between(this.position, share);
    this._turned(this.attitude, share);
    this._correction.apply(this.position, this.attitude);

    const { numbers } = this._rules;

    this.velocity.fromArray(numbers, NUMBER.velocity);
    this.rates.fromArray(numbers, NUMBER.rates);
    this.throttle = numbers[NUMBER.throttle]!;
    this.loadFactor = numbers[NUMBER.loadFactor]!;
    this.angleOfAttackRadians = numbers[NUMBER.angleOfAttackRadians]!;
    this.surfaces.fromArray(numbers, NUMBER.surfaces);
    this.fuelKilograms = numbers[NUMBER.fuelKilograms]!;
    this.stamina = numbers[NUMBER.stamina]!;
    this._showSystems(numbers);
  }

  /** @hot */
  protected _showSystems(numbers: Float32Array): void {
    const { systems } = this;
    const { systemsNow: at } = NUMBER;

    systems.engines[0] = numbers[at]!;
    systems.engines[1] = numbers[at + 1]!;
    systems.auxiliary = numbers[at + 2]!;
    systems.gear = numbers[at + 3]!;
    systems.ice = numbers[at + 4]!;
    systems.bay = numbers[at + 5]!;
    systems.gearWholeness = numbers[at + 6]!;
    systems.bayWholeness = numbers[at + 7]!;
    for (let index = 0; index < systems.legs.length; index += 1) {
      systems.legs[index] = numbers[NUMBER.wheels + index]!;
      systems.tyres[index] =
        numbers[NUMBER.wheels + systems.legs.length + index]!;
    }
  }

  /**
   * Flies on without a fight, in a wide circle over the land.
   * @hot
   */
  coast(seconds: number): void {
    const share = 1 - Math.exp(-seconds / LEVELS_SECONDS);
    const { velocity } = this;

    velocity.y -= velocity.y * share;
    velocity.setLength(
      velocity.length() + (CRUISE_SPEED - velocity.length()) * share,
    );
    velocity.applyAxisAngle(UP, (-CRUISE_SPEED / CRUISE_TURN_METERS) * seconds);
    this.position.addScaledVector(velocity, seconds);
    this.position.y +=
      Math.max(this._lowestCruise() - this.position.y, 0) * share;
    level
      .setFromAxisAngle(UP, Math.atan2(-velocity.x, -velocity.z))
      .multiply(bank);
    this.attitude.slerp(level, share);
    this.rates.set(0, 0, 0);
    this.loadFactor += (1 - this.loadFactor) * share;
    this.throttle += (CRUISE_THROTTLE - this.throttle) * share;
    this.angleOfAttackRadians -= this.angleOfAttackRadians * share;
    this.surfaces.multiplyScalar(1 - share);
  }

  /**
   * How high it has to be, for what is under it and what comes.
   * @hot
   */
  protected _lowestCruise(): number {
    const { position, velocity } = this;
    let highest = 0;

    for (const seconds of CRUISE_LOOKS_AHEAD_SECONDS) {
      highest = Math.max(
        highest,
        this._rules.groundHeight(
          position.x + velocity.x * seconds,
          position.z + velocity.z * seconds,
        ),
      );
    }

    return highest + LOWEST_CRUISE_METERS;
  }

  /** @hot */
  protected _between(target: Vector3, share: number): Vector3 {
    return target.lerpVectors(this._positions[0], this._positions[1], share);
  }

  /** @hot */
  protected _turned(target: Quaternion, share: number): Quaternion {
    return target.slerpQuaternions(
      this._attitudes[0],
      this._attitudes[1],
      share,
    );
  }

  /** @hot */
  protected _fly(controls: Readonly<Controls>): void {
    this._positions[0].copy(this._positions[1]);
    this._attitudes[0].copy(this._attitudes[1]);
    this._rules.hold(controls);
    this._rules.fly(STEP_SECONDS);
    this._read(1);
  }

  /** Has the step before go with the last one, to where the server has it. */
  protected _shift(): void {
    const [before, last] = this._positions;
    const [attitudeBeforeLast, attitude] = this._attitudes;
    const { numbers } = this._rules;

    before.sub(last).add(positionNow.fromArray(numbers, NUMBER.position));
    attitudeBeforeLast
      .premultiply(attitudeNow.copy(attitude).invert())
      .premultiply(attitudeNow.fromArray(numbers, NUMBER.attitude))
      .normalize();
  }

  /** @hot */
  protected _read(index: 0 | 1): void {
    const { numbers } = this._rules;

    this._positions[index].fromArray(numbers, NUMBER.position);
    this._attitudes[index].fromArray(numbers, NUMBER.attitude);
  }

  protected _write(you: View["you"]): void {
    const { numbers } = this._rules;

    numbers.set(you.position, NUMBER.position);
    numbers.set(you.velocity, NUMBER.velocity);
    numbers.set(you.attitude, NUMBER.attitude);
    numbers.set(you.rates, NUMBER.rates);
    numbers.set(you.airframe, NUMBER.airframe);
    numbers.set(you.damage.systems, NUMBER.systems);
    numbers[NUMBER.throttle] = you.throttle;
    numbers[NUMBER.loadFactor] = you.loadFactor;
    numbers[NUMBER.angleOfAttackRadians] = you.angleOfAttackRadians;
    numbers.set(you.surfaces, NUMBER.surfaces);
    numbers[NUMBER.fuelKilograms] = you.fuelKilograms;
    numbers[NUMBER.stamina] = you.stamina;

    const { engines, auxiliary, gear, ice, bay, gearWholeness, bayWholeness } =
      you.systems;

    numbers.set(
      [...engines, auxiliary, gear, ice, bay, gearWholeness, bayWholeness],
      NUMBER.systemsNow,
    );
    numbers.set([...you.systems.legs, ...you.systems.tyres], NUMBER.wheels);
  }
}
