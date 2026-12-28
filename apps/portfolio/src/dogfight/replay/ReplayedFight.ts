import { Vector3 } from "three";
import {
  jetOf,
  type ShownFight,
  ShownJet,
  type ShownMissile,
} from "../combat/ShownFight";
import { Falling } from "../combat/Falling";
import type { Fallen } from "../combat/fallenOf";
import { SEATS, type Who } from "../combat/seats";
import { type GroundHeight, type Wreck, wreckOf } from "../combat/wreckOf";
import type { FightEvent } from "../net/messages";
import { glidePlace, type Moment } from "./glide";
import type { RecordedFrame } from "./Recording";

/** After the end, to see it go down. */
export const AFTERMATH_SECONDS = 6;

export type ReplayListener = {
  /** What was in the air before is not of this showing. */
  onCut: () => void;
  onEvent: (event: FightEvent) => void;
  /** Told while the jet is still as it was */
  onFall: (wreck: Wreck, who: Who) => void;
};

/** A fight between two ends with one of them, or both. */
const JETS = ["own", "foe"] as const;

export const NOBODY: Fallen = { own: false, foe: false };

type ReplayedMissile = {
  follower: { position: Vector3; velocity: Vector3 };
  readonly kind: ShownMissile["kind"];
  isBurning: boolean;
};

/** What every replay does alike: missiles between two frames, and the end. */
export class ReplayedFight implements ShownFight {
  readonly own = new ShownJet();
  readonly foe = new ShownJet();

  /** Who does not come home */
  protected _fallen: Fallen = NOBODY;
  protected readonly _groundHeight: GroundHeight;
  /** What is looked at of each jet that is lost by now */
  protected readonly _bodies = new Map<Who, Falling>();
  protected readonly _missiles = new Map<number, ReplayedMissile>();
  /** Written over for each frame */
  protected readonly _moment: Moment = { share: 0, seconds: 0 };

  constructor(groundHeight: GroundHeight) {
    this._groundHeight = groundHeight;
  }

  get missiles(): ReadonlyMap<number, ShownMissile> {
    return this._missiles;
  }

  /** @hot */
  protected _showMissiles(
    before: RecordedFrame,
    after: RecordedFrame,
    share: number,
  ): void {
    const { _moment: moment } = this;
    const length = after.seconds - before.seconds;

    moment.share = share;
    moment.seconds = length;
    for (const id of this._missiles.keys()) {
      if (!before.missileOf(id)) this._missiles.delete(id);
    }
    for (let i = 0; i < before.count; i += 1) {
      const { id, kind, isBurning, position, velocity } = before.missiles[i]!;
      const next = after.missileOf(id);
      const shown = this._missiles.get(id) ?? this._addMissile(id, kind);

      shown.isBurning = isBurning;
      shown.follower.velocity.copy(velocity);
      if (next) {
        glidePlace(shown.follower.position, before.missiles[i]!, next, moment);
        shown.follower.velocity.lerp(next.velocity, share);
      } else {
        // It ends before the next frame, and does not wait there until then
        shown.follower.position
          .copy(position)
          .addScaledVector(velocity, share * length);
      }
    }
  }

  protected _addMissile(
    id: number,
    kind: ShownMissile["kind"],
  ): ReplayedMissile {
    const missile = {
      follower: { position: new Vector3(), velocity: new Vector3() },
      kind,
      isBurning: false,
    };

    this._missiles.set(id, missile);

    return missile;
  }

  /** The fight is over: whoever is lost in it falls. */
  protected _fall(onFall: ReplayListener["onFall"]): void {
    this._missiles.clear();
    for (const who of JETS) {
      if (!this._fallen[who]) continue;

      onFall(wreckOf(this[who], this._groundHeight), who);
      this._bringDown(who);
    }
    for (const who of SEATS) this._seat(who).isFiring = false;
  }

  /** The jet in a seat, and one that nobody sees for a seat that is empty. */
  protected _seat(who: Who): ShownJet {
    return jetOf(this, who);
  }

  /** One is no jet any more, but a body that falls. */
  protected _bringDown(who: Who): void {
    const jet = this._seat(who);
    const body = new Falling("body");

    body.blowOff(jet, this._groundHeight);
    this._bodies.set(who, body);
    jet.isFiring = false;
    jet.isSeen = false;
    jet.position.copy(body.position);
    jet.velocity.copy(body.velocity);
  }

  /** @hot */
  protected _flyOn(seconds: number): void {
    for (const who of SEATS) {
      const jet = this._seat(who);

      if (!jet.isSeen) continue;

      jet.position.addScaledVector(jet.velocity, seconds);
    }
    this._sink(seconds);
  }

  /**
   * The picture goes on with what is left of the jets that are lost.
   * @hot
   */
  protected _sink(seconds: number): void {
    for (const who of this._bodies.keys()) {
      const body = this._bodies.get(who)!;
      const jet = this._seat(who);

      body.advance(seconds, this._groundHeight);
      jet.position.copy(body.position);
      jet.velocity.copy(body.velocity);
    }
  }
}
