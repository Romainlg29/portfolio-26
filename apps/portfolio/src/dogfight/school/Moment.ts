import { Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import type { FightEvent, Side } from "../net/messages";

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
  isRadarOn = true;
  readonly tally = emptyTally();

  /** Missiles of the other jet that are in the air */
  protected readonly _coming = new Set<number>();

  reset(): void {
    Object.assign(this.tally, emptyTally());
    this._coming.clear();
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
    }
    this.lock = view?.you.lock ?? 0;
    this.isRadarOn = view?.sensors.radar.mode !== "off";
  }

  hear(event: FightEvent, side: Side): void {
    const { tally } = this;

    switch (event.type) {
      case "targetDowned":
        tally.downed += 1;
        break;
      case "hit":
        if (event.on === side) tally.hitsOnOwn += 1;
        else tally.hitsOnFoe += 1;
        break;
      case "launched":
        if (event.by === side) tally.launched += 1;
        else this._coming.add(event.missile);
        break;
      case "missileEnded":
        if (this._coming.delete(event.missile) && !event.hasHit) {
          tally.evaded += 1;
        }
        break;
      case "decoyReleased":
        if (event.by === side) tally.flares += 1;
        break;
      case "chaffReleased":
        if (event.by === side) tally.chaff += 1;
        break;
      case "downed":
    }
  }
}
