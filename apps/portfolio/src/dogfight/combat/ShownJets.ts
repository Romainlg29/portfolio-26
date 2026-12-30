import { Vector4 } from "three";
import type { Follower } from "../flight/Follower";
import type { SeenJet, Side, View } from "../net/messages";
import type { OtherJets } from "./OtherJets";
import { OTHERS, SEATS, seatAt, type Who } from "./seats";
import { ShownJet } from "./ShownFight";

/** The others' surfaces are told of twenty times a second, and move on between. */
const SURFACES_SECONDS = 0.05;

const seenSurfaces = new Vector4();

/** All the jets of a fight as they are drawn, each in its seat. */
export class ShownJets implements Readonly<Record<Who, ShownJet>> {
  readonly own = new ShownJet();
  readonly foe = new ShownJet();
  readonly jet3 = new ShownJet();
  readonly jet4 = new ShownJet();
  readonly jet5 = new ShownJet();
  readonly jet6 = new ShownJet();
  readonly jet7 = new ShownJet();
  readonly jet8 = new ShownJet();

  /** Of the jets that are seen now, by their seat */
  protected readonly _seen = new Map<Who, SeenJet>();

  /** What was seen before is of another fight. */
  reset(): void {
    this._seen.clear();
    for (const who of OTHERS) {
      this[who].isSeen = false;
      this[who].position.set(0, 0, 0);
    }
  }

  /** Nobody fires any more. */
  holdFire(): void {
    for (const who of SEATS) this[who].isFiring = false;
  }

  /**
   * Takes in who is seen by the last word of the server. The own seat is only told of
   * to whoever watches from outside.
   */
  see({ foe, others, sensors }: View, side: Side, isAmongMany: boolean): void {
    this._seen.clear();
    if (foe) {
      const { targetId } = sensors;
      const who =
        isAmongMany && targetId !== null ? seatAt(targetId, side) : "foe";

      if (who !== "own") this._seen.set(who, foe);
    }
    for (const other of others) {
      this._seen.set(seatAt(other.id, side), other);
    }
  }

  /** Whether the server told of the jet in a seat by its last word. */
  isToldOf(who: Who): boolean {
    return this._seen.has(who);
  }

  /**
   * Puts each of the others where it is now, and as it was last seen.
   * @hot
   */
  follow(others: OtherJets, view: View, side: Side, seconds: number): void {
    const isLive = view.phase === "live";
    const share = 1 - Math.exp(-seconds / SURFACES_SECONDS);

    for (const who of OTHERS) this[who].isSeen = this._seen.has(who);
    if (view.foe) {
      for (const who of this._seen.keys()) {
        if (this._seen.get(who) === view.foe) this._place(who, others.foe);
      }
    }
    for (const { id } of view.others) {
      const jet = others.seen.get(id);

      if (jet) this._place(seatAt(id, side), jet);
    }
    for (const who of this._seen.keys()) {
      const seen = this._seen.get(who)!;
      const jet = this[who];

      jet.health = seen.health;
      jet.airframe = seen.airframe;
      jet.damage = seen.damage;
      jet.isFiring = isLive && seen.isFiring;
      jet.spool(seen.throttle, seen.systems.engines);
      jet.isBayOpen = seen.isBayOpen;
      jet.gear = seen.systems.gear;
      jet.broken = seen.systems.broken;
      jet.wingStores = seen.wingStores;
      jet.surfaces.lerp(seenSurfaces.fromArray(seen.surfaces), share);
    }
  }

  /**
   * They fly on by themselves, once there is no word of them any more.
   * @hot
   */
  coast(seconds: number): void {
    for (const who of OTHERS) {
      this[who].position.addScaledVector(this[who].velocity, seconds);
    }
  }

  /** @hot */
  protected _place(
    who: Who,
    { position, attitude, velocity, loadFactor }: Follower,
  ): void {
    const jet = this[who];

    jet.position.copy(position);
    jet.attitude.copy(attitude);
    jet.velocity.copy(velocity);
    jet.loadFactor = loadFactor;
  }
}
