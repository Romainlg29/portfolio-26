import { MathUtils, Quaternion, Vector3 } from "three";
import type { Controls } from "../flight/Rules";
import type { View } from "../net/messages";
import type { Combat } from "./Combat";
import { gunLead } from "./gunLead";
import { isFireHeld } from "./isFireHeld";
import { trackOfTarget } from "./TargetChoice";

/** Farther off than this a burst hits little, and the pilot aims alone. */
const MOST_METERS = 1200;
/** With the nose so near the mark it holds all of it, and lets go by so far off. */
const HOLDS_WITHIN_RADIANS = MathUtils.degToRad(5);
const LETS_GO_RADIANS = MathUtils.degToRad(15);
/** How much of the mark's way off the nose it takes out each second. */
const PITCH_GAIN = 2.2;
/** What it remembers of an error that stays, and how much of it. */
const REMEMBERS = 1.5;
const MOST_REMEMBERED = 0.08;
/** Full pedal for a mark some 4 degrees to the side. */
const YAW_GAIN = 14;
const ROLL_GAIN = 0.7;
/** Turns smaller than this, in radians a second, are not worth a roll. */
const ROLLS_FROM = 0.04;
const ROLLS_FULLY = 0.12;
/** A stick aft asks for so many g more than level flight does. */
const LOADS_AFT = 6;
const LOADS_FORWARD = 4;
const GRAVITY = 9.80665;
/** How long it takes to see that the mark moves otherwise. */
const NOTICES_SECONDS = 0.1;
/** What the keys still do while it holds the mark. */
const KEYS_KEPT = 0.3;
/** How near the middle of a jet the nose has to point for the rounds to go. */
const HIT_METERS = 5;
const LEAST_HIT_RADIANS = 0.004;

const lead = new Vector3();
const turn = new Vector3();
const inverse = new Quaternion();
const towards = new Vector3();
const drift = new Vector3();
/** What the lead is taken on */
const mark = { towards, drift, acceleration: drift as Readonly<Vector3> };

const clamp = (value: number): number => Math.min(Math.max(value, -1), 1);

const mixed = (keys: number, help: number, share: number): number =>
  clamp(keys * (1 - share * (1 - KEYS_KEPT)) + help * share);

/**
 * Aiming help for the gun, as the fire control of some jets has it: while the
 * trigger is held with the nose near the mark, the flight computer flies it onto
 * the mark, and lets the rounds go only once they would hit.
 */
export class GunAid {
  /** Whether it has the stick now */
  isHolding = false;

  /** The way to the mark, a unit vector in the world, a frame ago */
  protected readonly _mark = new Vector3();
  /** How fast it goes round, seen from the world */
  protected readonly _markRate = new Vector3();
  protected _remembered = 0;

  /**
   * Has its share in what is held, once a frame.
   * @hot
   */
  steer(combat: Combat, controls: Controls, seconds: number): void {
    const view = combat.view;
    const meters = view && controls.isFiring ? this._see(combat, view) : null;

    if (meters === null) {
      this._reset();

      return;
    }

    const { own } = combat;

    inverse.copy(own.attitude).invert();
    towards.copy(lead).normalize();
    if (this.isHolding && seconds > 0) {
      const share = 1 - Math.exp(-seconds / NOTICES_SECONDS);

      turn.subVectors(towards, this._mark).divideScalar(seconds);
      this._markRate.addScaledVector(turn.sub(this._markRate), share);
    }
    this._mark.copy(towards);
    this.isHolding = true;

    towards.applyQuaternion(inverse);
    turn.copy(this._markRate).applyQuaternion(inverse);

    const off = Math.acos(clamp(-towards.z));
    const up = Math.atan2(towards.y, -towards.z);
    const right = Math.atan2(towards.x, -towards.z);
    const share = MathUtils.smoothstep(
      LETS_GO_RADIANS - off,
      0,
      LETS_GO_RADIANS - HOLDS_WITHIN_RADIANS,
    );

    this._remembered = MathUtils.clamp(
      this._remembered + up * seconds,
      -MOST_REMEMBERED,
      MOST_REMEMBERED,
    );

    // How fast the nose should go round: with the mark, and on towards it
    const pitching = turn.y + PITCH_GAIN * up + REMEMBERS * this._remembered;
    const turning = turn.x + PITCH_GAIN * right;
    const loads = pitching > 0 ? LOADS_AFT : LOADS_FORWARD;
    const pitch = (pitching * own.velocity.length()) / (GRAVITY * loads);
    // It rolls to have the lift where the nose has to go
    const roll =
      Math.atan2(turning, Math.abs(pitching)) *
      ROLL_GAIN *
      MathUtils.smoothstep(
        Math.sqrt(turning * turning + pitching * pitching),
        ROLLS_FROM,
        ROLLS_FULLY,
      );

    controls.pitch = mixed(controls.pitch, pitch, share);
    controls.roll = mixed(controls.roll, roll, share);
    controls.yaw = mixed(controls.yaw, right * YAW_GAIN, share);
    controls.isFiring =
      share < 1 || off < Math.max(HIT_METERS / meters, LEAST_HIT_RADIANS);
  }

  /**
   * Writes the lead on the jet that the pilot goes for.
   * @returns How far it is, or null where there is nothing to help with
   * @hot
   */
  protected _see(combat: Combat, view: View): number | null {
    const { own, others } = combat;

    if (view.phase !== "live" || view.you.rounds === 0 || own.isPilotOut) {
      return null;
    }
    if (isFireHeld(view)) return null;

    const track = trackOfTarget(view.sensors);

    if (!track || track.rangeMeters === null || track.ageSeconds >= 1) {
      return null;
    }

    const foe = others.seen.get(track.id);

    if (!foe) return null;

    towards.subVectors(foe.position, own.position);

    const meters = towards.length();

    if (meters >= MOST_METERS) return null;

    drift.subVectors(foe.velocity, own.velocity);
    mark.acceleration = foe.acceleration;
    gunLead(lead, mark);
    turn.set(0, 0, -1).applyQuaternion(own.attitude);

    return turn.angleTo(lead) < LETS_GO_RADIANS ? meters : null;
  }

  protected _reset(): void {
    this.isHolding = false;
    this._markRate.set(0, 0, 0);
    this._remembered = 0;
  }
}
