import { type Ahead, Follower } from "../flight/Follower";
import type { View } from "../net/messages";
import { trackOfTarget } from "./TargetChoice";

/** The other jets of a fight, each followed for as long as it is seen. */
export class OtherJets {
  /** Whom the pilot goes for: another one, once they choose another */
  foe = new Follower();
  /** All that are seen now, by their place in `SIDES`: the foe is one of them */
  readonly seen = new Map<number, Follower>();
  /** Whether there has been more than one to go for in this fight */
  hasChoice = false;

  protected _foeId: number | null = null;

  reset(): void {
    this.foe.lose();
    this.seen.clear();
    this.hasChoice = false;
    this._foeId = null;
  }

  see(view: View, ahead: Ahead): void {
    const { foe, others, sensors, step } = view;

    this.hasChoice ||= sensors.tracks.length > 1;
    this._turnTo(trackOfTarget(sensors)?.id ?? this._foeId);
    this._forget(view);
    if (foe) {
      if (this._foeId !== null) this.seen.set(this._foeId, this.foe);
      this.foe.see(foe, step, ahead);
    } else this.foe.lose();

    for (const other of others) {
      const jet = this.seen.get(other.id) ?? new Follower();

      this.seen.set(other.id, jet);
      jet.see(other, step, ahead);
    }
  }

  /** @hot */
  show(aheadSeconds: number, seconds: number): void {
    for (const jet of this.seen.values()) {
      if (jet !== this.foe) jet.show(aheadSeconds, seconds);
    }
    // One that is lost flies on as it is: nothing says where
    if (this.foe.isKnown) this.foe.show(aheadSeconds, seconds);
  }

  /** Has another jet for the foe where it is, and not on its way there. */
  protected _turnTo(id: number | null): void {
    if (id === this._foeId || id === null) return;

    if (this._foeId !== null) this.foe = this.seen.get(id) ?? new Follower();
    this._foeId = id;
  }

  protected _forget({ foe, others }: View): void {
    for (const id of this.seen.keys()) {
      const isFoeSeen = id === this._foeId && foe !== null;

      if (!isFoeSeen && !others.some((other) => other.id === id)) {
        this.seen.delete(id);
      }
    }
  }
}
