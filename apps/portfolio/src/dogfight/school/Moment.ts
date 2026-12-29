import { Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import type { MissileKind, View } from "../net/messages";

/** A missile as it was seen last. */
type Coming = { seenAt: number; meters: number };

const newComing = (): Coming => ({ seenAt: 0, meters: Infinity });

/** Out of sight for this long after it was near, a missile has gone by. */
const GONE_STEPS = 60;
const NEAR_METERS = 5000;
/** Farther off it coasts where no camera sees it, and may still come. */
const LOST_STEPS = 60 * 25;

/** Where a radar is that only its bearing is known of. */
const FAR_METERS = 20_000;

const path = new Vector3();

/** The pilot's jet and what is round it, as the coach and the instructor see it. */
export class Moment {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  /** Where the nose, the canopy and the right wing point in the world */
  readonly nose = new Vector3(0, 0, -1);
  readonly up = new Vector3(0, 1, 0);
  /** Which way it flies over the ground, a level unit vector */
  readonly heading = new Vector3(0, 0, -1);
  /** To the other jet, and how that flies. Only true while `hasFoe` */
  readonly toFoe = new Vector3();
  readonly foeVelocity = new Vector3();
  hasFoe = false;
  /**
   * To what is to be minded now: the nearest missile, else the other jet, or where its
   * radar is heard from, or where it was seen last. Null before there is any of it.
   */
  toThreat: Vector3 | null = null;
  speed = 0;
  /** How steeply it climbs, in radians */
  climbRadians = 0;
  loadFactor = 1;
  angleOfAttackRadians = 0;
  stamina = 1;
  throttle = 0;
  metersOverGround = 0;
  /** Towards a launch, from 0 to 1 */
  lock = 0;
  weapon: MissileKind = "aam_short_range";
  /** How many missiles are on their way here */
  coming = 0;
  /** To the nearest of them that is seen */
  missileMeters = Infinity;

  /**
   * Missiles that come for the pilot, as each was seen last. Not all launches are told:
   * only what the sensors have is known of.
   */
  protected readonly _coming = new Map<number, Coming>();
  protected readonly _lastSeen = new Vector3();
  protected readonly _toThreat = new Vector3();

  reset(): void {
    this._coming.clear();
    this.toThreat = null;
  }

  /** @hot */
  read(
    { own, foe, view, shown }: Combat,
    groundHeight: (x: number, z: number) => number,
  ): void {
    const { position, velocity, attitude } = own;

    this.position.copy(position);
    this.velocity.copy(velocity);
    this.nose.set(0, 0, -1).applyQuaternion(attitude);
    this.up.set(0, 1, 0).applyQuaternion(attitude);
    // Through the air, as the display has it
    path.subVectors(velocity, shown.own.wind);
    this.speed = path.length();
    this.climbRadians = Math.asin(
      Math.min(Math.max(path.y / Math.max(this.speed, 1), -1), 1),
    );
    path.setY(0);
    // Straight up there is none: the last one stays
    if (path.lengthSq() > 1) this.heading.copy(path).normalize();
    this.loadFactor = own.loadFactor;
    this.angleOfAttackRadians = own.angleOfAttackRadians;
    this.stamina = own.stamina;
    this.throttle = own.throttle;
    this.metersOverGround = position.y - groundHeight(position.x, position.z);
    this.hasFoe = view !== null && view.foe !== null;
    if (this.hasFoe) {
      this.toFoe.subVectors(foe.position, position);
      this.foeVelocity.copy(foe.velocity);
      this._lastSeen.copy(foe.position);
      this.toThreat = this._toThreat;
    }
    this.lock = view?.you.lock ?? 0;
    this.weapon = view?.you.weapon ?? "aam_short_range";
    if (view) {
      this._follow(view);
      this._mind(view);
    }
  }

  /** @hot */
  protected _mind({ missiles, sensors }: View): void {
    const to = this._toThreat.subVectors(this._lastSeen, this.position);
    const warning = sensors.radarWarnings[0];

    if (!this.hasFoe && warning) {
      const { bearingRadians: bearing } = warning;

      to.set(Math.sin(bearing), 0, -Math.cos(bearing)).multiplyScalar(
        FAR_METERS,
      );
      this.toThreat = to;
    }

    let nearest = Infinity;

    this.missileMeters = Infinity;

    for (const { isYours, position } of missiles) {
      if (isYours) continue;

      path.set(position[0], position[1], position[2]).sub(this.position);
      if (path.length() >= nearest) continue;

      nearest = path.length();
      this.missileMeters = nearest;
      to.copy(path);
      this.toThreat = to;
    }
  }

  /** @hot */
  protected _follow({ missiles, step }: View): void {
    for (const missile of missiles) {
      if (missile.isYours) continue;

      let known = this._coming.get(missile.id);

      if (!known) {
        known = newComing();
        this._coming.set(missile.id, known);
      }
      known.seenAt = step;
      known.meters = path
        .set(missile.position[0], missile.position[1], missile.position[2])
        .distanceTo(this.position);
    }
    for (const id of this._coming.keys()) this._forget(id, step);
    this.coming = this._coming.size;
  }

  /**
   * Lets go of one that was not seen for long enough to be gone.
   * @hot
   */
  protected _forget(id: number, step: number): void {
    const known = this._coming.get(id);

    if (!known) return;

    const longest = known.meters < NEAR_METERS ? GONE_STEPS : LOST_STEPS;

    if (step - known.seenAt >= longest) this._coming.delete(id);
  }
}
