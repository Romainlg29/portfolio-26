import { Vector3 } from "three";
import {
  type ShownFight,
  ShownJet,
  type ShownMissile,
} from "../combat/ShownFight";
import { Falling } from "../combat/Falling";
import type { Fallen } from "../combat/fallenOf";
import type { Who } from "../combat/seats";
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

/** Only a fight between two is shown again. */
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
  /** What is looked at of a jet once it is lost */
  protected readonly _bodies = {
    own: new Falling("body"),
    foe: new Falling("body"),
  };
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
      const jet = this[who];

      jet.isFiring = false;
      if (!this._fallen[who]) continue;

      onFall(wreckOf(jet, this._groundHeight), who);
      this._bodies[who].blowOff(jet, this._groundHeight);
      jet.isSeen = false;
      this._followBody(who);
    }
  }

  /** @hot */
  protected _flyOn(seconds: number): void {
    for (const who of JETS) {
      const jet = this[who];

      if (this._fallen[who]) {
        this._bodies[who].advance(seconds, this._groundHeight);
        this._followBody(who);
      } else {
        jet.position.addScaledVector(jet.velocity, seconds);
      }
    }
  }

  /**
   * The picture goes on with what is left of a jet.
   * @hot
   */
  protected _followBody(who: (typeof JETS)[number]): void {
    this[who].position.copy(this._bodies[who].position);
    this[who].velocity.copy(this._bodies[who].velocity);
  }
}
