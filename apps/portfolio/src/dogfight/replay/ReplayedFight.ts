import { Vector3 } from "three";
import {
  type ShownFight,
  ShownJet,
  type ShownMissile,
} from "../combat/ShownFight";
import type { Fallen } from "../combat/fallenOf";
import { type GroundHeight, type Wreck, wreckOf } from "../combat/wreckOf";
import type { FightEvent } from "../net/messages";
import { BLAST_PACE } from "../scene/Effects";
import { particleKinds } from "../scene/kinds";
import type { RecordedFrame } from "./Recording";

/** After the end, to see the fire. */
export const AFTERMATH_SECONDS = 3.2;
/** What is left of a jet goes on as its fire does. */
const FALLS_BEHIND = particleKinds.fireball.drag;

export type ReplayListener = {
  /** What was in the air before is not of this showing. */
  onCut: () => void;
  onEvent: (event: FightEvent) => void;
  onFall: (wreck: Wreck) => void;
};

type ReplayedMissile = {
  follower: { position: Vector3; velocity: Vector3 };
  readonly kind: ShownMissile["kind"];
  isBurning: boolean;
};

/** What every replay does alike: missiles between two frames, and the end. */
export class ReplayedFight implements ShownFight {
  readonly own = new ShownJet();
  readonly foe = new ShownJet();

  protected readonly _groundHeight: GroundHeight;
  protected readonly _missiles = new Map<number, ReplayedMissile>();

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
    const length = after.seconds - before.seconds;

    for (const id of this._missiles.keys()) {
      if (!before.missileOf(id)) this._missiles.delete(id);
    }
    for (let i = 0; i < before.count; i += 1) {
      const { id, kind, isBurning, position, velocity } = before.missiles[i]!;
      const next = after.missileOf(id);
      const shown = this._missiles.get(id) ?? this._addMissile(id, kind);

      shown.isBurning = isBurning;
      shown.follower.position.copy(position);
      shown.follower.velocity.copy(velocity);
      if (next) shown.follower.position.lerp(next.position, share);
      // It ends before the next frame, and does not wait there until then
      else shown.follower.position.addScaledVector(velocity, share * length);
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
  protected _fall(fallen: Fallen, onFall: ReplayListener["onFall"]): void {
    this._missiles.clear();
    for (const who of ["own", "foe"] as const) {
      const jet = this[who];

      jet.isFiring = false;
      if (!fallen[who]) continue;

      const wreck = wreckOf(jet, this._groundHeight);

      onFall(wreck);
      jet.isSeen = false;
      jet.position.copy(wreck.position);
      jet.velocity.copy(wreck.velocity).multiplyScalar(BLAST_PACE);
    }
  }

  /** @hot */
  protected _flyOn(seconds: number): void {
    const { own, foe } = this;

    // Where it was, the picture goes on: it does not stop with the jet
    if (!own.isSeen) own.velocity.multiplyScalar(1 - FALLS_BEHIND * seconds);
    if (!foe.isSeen) foe.velocity.multiplyScalar(1 - FALLS_BEHIND * seconds);
    own.position.addScaledVector(own.velocity, seconds);
    foe.position.addScaledVector(foe.velocity, seconds);
  }
}
