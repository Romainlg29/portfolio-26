import { Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import type { FightEvent, MissileKind, Side, View } from "../net/messages";

type HitEvent = Extract<FightEvent, { type: "hit" }>;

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

/** What has happened in a lesson so far. */
export type Tally = {
  downed: number;
  /** Rounds and missiles that struck the other jet */
  hitsOnFoe: number;
  hitsOnOwn: number;
  launched: number;
  /** Missiles that came for the pilot, and went by */
  evaded: number;
  flares: number;
  chaff: number;
};

const emptyTally = (): Tally => ({
  downed: 0,
  hitsOnFoe: 0,
  hitsOnOwn: 0,
  launched: 0,
  evaded: 0,
  flares: 0,
  chaff: 0,
});

/** The pilot's jet and what is round it, as a lesson is judged by it. */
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
  isLimiterOff = false;
  /** How many missiles are on their way here */
  coming = 0;
  /** To the nearest of them that is seen */
  missileMeters = Infinity;
  readonly tally = emptyTally();

  /**
   * Missiles that come for the pilot, as each was seen last. Not all launches are told:
   * only what the sensors have is known of.
   */
  protected readonly _coming = new Map<number, Coming>();
  /** The step up to which one that is gone has struck, and was not evaded */
  protected _struckUntil = 0;
  protected readonly _lastSeen = new Vector3();
  protected readonly _toThreat = new Vector3();

  reset(): void {
    Object.assign(this.tally, emptyTally());
    this._coming.clear();
    this._struckUntil = 0;
    this.toThreat = null;
  }

  /** @hot */
  read(
    { own, foe, view, shown, input }: Combat,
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
    this.isLimiterOff = input.controls.isLimiterOff;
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

    if (step - known.seenAt < longest) return;

    this._coming.delete(id);
    if (known.seenAt > this._struckUntil) this.tally.evaded += 1;
  }

  hear(event: FightEvent, side: Side): void {
    const { tally } = this;

    switch (event.type) {
      case "targetDowned":
        tally.downed += 1;
        break;
      case "hit":
        if (event.on === side) this._takeHit(event.weapon);
        else tally.hitsOnFoe += 1;
        break;
      case "launched":
        if (event.by === side) tally.launched += 1;
        break;
      case "decoyReleased":
        if (event.by === side) tally.flares += 1;
        break;
      case "chaffReleased":
        if (event.by === side) tally.chaff += 1;
        break;
      case "missileEnded":
      case "downed":
    }
  }

  protected _takeHit(weapon: HitEvent["weapon"]): void {
    this.tally.hitsOnOwn += 1;
    if (weapon === "gun") return;

    for (const { seenAt } of this._coming.values()) {
      this._struckUntil = Math.max(this._struckUntil, seenAt);
    }
  }
}
