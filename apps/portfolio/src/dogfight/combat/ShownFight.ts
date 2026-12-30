import { Quaternion, Vector3, Vector4 } from "three";
import { brokenIn } from "../airfields/broken";
import type { OwnJet } from "../flight/OwnJet";
import type { SeenJet, SeenMissile } from "../net/messages";
import { type Airframe, type Damage, NO_DAMAGE, WHOLE } from "./parts";
import type { Other, Who } from "./seats";

const NO_STORES: SeenJet["wingStores"] = {};

/** A jet as it is to be drawn from outside, now or in a replay. */
export class ShownJet {
  readonly position = new Vector3();
  readonly attitude = new Quaternion();
  readonly velocity = new Vector3();
  /** Elevons as they pitch and as they roll, split rudders, air brake */
  readonly surfaces = new Vector4();
  /** How the air about it moves, metres a second, and how strong its gusts are */
  readonly wind = new Vector3();
  /** Nose up, right wing down, nose right, radians a second. Only a recorded flight tells */
  readonly rates = new Vector3();
  gusts = 0;
  /** What the engines that turn make of the lever */
  throttle = 0;
  /** How fast each engine turns, from 0 to 1 */
  readonly engines: [left: number, right: number] = [1, 1];
  loadFactor = 1;
  health = 100;
  airframe: Airframe = WHOLE;
  damage: Damage = NO_DAMAGE;
  isSeen = false;
  isFiring = false;
  isBayOpen = false;
  /** How far its landing gear is out, from 0 to 1 */
  gear = 0;
  /** What of its wheels is gone: `airfields/broken.ts` */
  broken = 0;
  wingStores = NO_STORES;

  /** @hot */
  spool(throttle: number, engines: readonly [number, number]): void {
    this.engines[0] = engines[0];
    this.engines[1] = engines[1];
    this.throttle = throttle * Math.max(engines[0], engines[1]);
  }

  /**
   * Goes as the visitor's own does.
   * @hot
   */
  flyAs(own: Readonly<OwnJet>): void {
    this.position.copy(own.position);
    this.attitude.copy(own.attitude);
    this.velocity.copy(own.velocity);
    this.surfaces.copy(own.surfaces);
    this.loadFactor = own.loadFactor;
    this.gear = own.systems.gear;
    this.broken = brokenIn(own.systems);
    this.spool(own.throttle, own.systems.engines);
  }

  /** @hot */
  copy(jet: Readonly<ShownJet>): this {
    this.position.copy(jet.position);
    this.attitude.copy(jet.attitude);
    this.velocity.copy(jet.velocity);
    this.surfaces.copy(jet.surfaces);
    this.wind.copy(jet.wind);
    this.rates.copy(jet.rates);
    this.gusts = jet.gusts;
    this.throttle = jet.throttle;
    this.engines[0] = jet.engines[0];
    this.engines[1] = jet.engines[1];
    this.loadFactor = jet.loadFactor;
    this.health = jet.health;
    this.airframe = jet.airframe;
    this.damage = jet.damage;
    this.isSeen = jet.isSeen;
    this.isFiring = jet.isFiring;
    this.isBayOpen = jet.isBayOpen;
    this.gear = jet.gear;
    this.broken = jet.broken;
    this.wingStores = jet.wingStores;

    return this;
  }

  /**
   * As it was between two moments.
   * @hot
   */
  between(
    before: Readonly<ShownJet>,
    after: Readonly<ShownJet>,
    share: number,
  ): void {
    this.copy(before);
    this.position.lerp(after.position, share);
    this.attitude.slerp(after.attitude, share);
    this.velocity.lerp(after.velocity, share);
    this.surfaces.lerp(after.surfaces, share);
  }
}

export type ShownMissile = {
  readonly follower: { readonly position: Vector3; readonly velocity: Vector3 };
  readonly kind: SeenMissile["kind"];
  readonly isBurning: boolean;
};

/**
 * All that the scene draws of a fight, whether it is on or told again. Beside
 * `own` and `foe` there are others only in a fight among many.
 */
export type ShownFight = {
  readonly own: ShownJet;
  readonly foe: ShownJet;
  readonly missiles: ReadonlyMap<number, ShownMissile>;
} & Readonly<Partial<Record<Other, ShownJet>>>;

/** In place of a jet that a fight does not have. */
const NOBODY: ShownJet = new ShownJet();

/** @hot */
export const jetOf = (
  fight: Readonly<Partial<Record<Who, ShownJet>>>,
  who: Who,
): ShownJet => fight[who] ?? NOBODY;
