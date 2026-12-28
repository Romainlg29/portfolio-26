import type { OtherJet, Side, View } from "../net/messages";
import { OTHERS, type Other, seatAt } from "./seats";
import type { ShownJets } from "./ShownJets";

/** Whoever is lost sees where it ended, before the picture goes to another jet. */
const LOOKS_BACK_SECONDS = 4;

/**
 * Whom a pilot watches who is lost while the others fight on. The jet that is
 * watched takes the visitor's own seat, as the middle of the picture is there.
 */
export class Spectator {
  /** The seat of the jet that is watched, or null while there is none */
  watched: Other | null = null;

  protected _seconds = 0;

  reset(): void {
    this.watched = null;
    this._seconds = 0;
  }

  /** Goes to the next jet that still flies. */
  next(jets: ShownJets): void {
    if (this._seconds < LOOKS_BACK_SECONDS) {
      this._seconds = LOOKS_BACK_SECONDS;

      return;
    }

    const from = this.watched === null ? -1 : OTHERS.indexOf(this.watched);

    for (let step = 1; step <= OTHERS.length; step += 1) {
      const who = OTHERS[(from + step) % OTHERS.length]!;

      if (who !== this.watched && jets[who].isSeen) {
        this.watched = who;

        return;
      }
    }
  }

  /**
   * Goes on by a frame, once the jets are where they are now.
   * @hot
   */
  advance(jets: ShownJets, view: View, side: Side, seconds: number): void {
    this._seconds += seconds;
    if (this._seconds >= LOOKS_BACK_SECONDS) this._choose(jets, view, side);

    const { own } = jets;

    own.isSeen = this.watched !== null;
    own.isFiring = false;
    if (this.watched === null) return;

    own.copy(jets[this.watched]);
    // It is drawn once
    jets[this.watched].isSeen = false;
  }

  /**
   * Stays with the jet for as long as it flies. The next is a friend's, or else
   * the nearest.
   * @hot
   */
  protected _choose(jets: ShownJets, { others }: View, side: Side): void {
    if (this.watched !== null && jets[this.watched].isSeen) return;

    const friend = this._friend(others);
    const seat = friend ? seatAt(friend.id, side) : "own";

    this.watched = seat === "own" ? this._nearest(jets) : seat;
  }

  /** @hot */
  protected _friend(others: readonly OtherJet[]): OtherJet | null {
    for (const other of others) if (other.isFriend) return other;

    return null;
  }

  protected _nearest(jets: ShownJets): Other | null {
    let nearest: Other | null = null;
    let least = Infinity;

    for (const who of OTHERS) {
      const meters = jets[who].position.distanceTo(jets.own.position);

      if (!jets[who].isSeen || meters >= least) continue;

      nearest = who;
      least = meters;
    }

    return nearest;
  }
}
