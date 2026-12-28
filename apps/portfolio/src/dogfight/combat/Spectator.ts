import { Vector3 } from "three";
import type { OtherJet, Side, View } from "../net/messages";
import { OTHERS, SEATS, seatAt, type Who } from "./seats";
import { ShownJet } from "./ShownFight";
import type { ShownJets } from "./ShownJets";

/** Whoever is lost sees where it ended, before the picture goes to another jet. */
const LOOKS_BACK_SECONDS = 4;
/** And so does whoever watches one that is lost. */
const LINGERS_SECONDS = 3;

/**
 * Whom somebody watches who is lost while the others fight on, or who came only
 * to watch. The jet that is watched takes the visitor's own seat, as the middle
 * of the picture is there. For one who flies none of them another jet has that
 * seat: the two change places.
 */
export class Spectator {
  /** The seat of the jet that is watched, or null while there is none */
  watched: Who | null = null;
  /** Whether the visitor flies none of the jets, and never did */
  isApart = false;

  protected _seconds = 0;
  /** Since the one that is watched was lost */
  protected _lostSeconds = 0;
  protected _isNextWanted = false;
  /** The seat that has changed places with the own one, if one has */
  protected _swapped: Who | null = null;
  protected readonly _between = new ShownJet();
  /** Where the picture was last */
  protected readonly _place = new Vector3();

  reset(isApart = false): void {
    this.isApart = isApart;
    this.watched = null;
    this._seconds = isApart ? LOOKS_BACK_SECONDS : 0;
    this._lostSeconds = 0;
    this._isNextWanted = false;
    this._swapped = null;
  }

  /** Goes to the next jet that still flies. */
  next(): void {
    this._isNextWanted = true;
  }

  /** Where a jet is drawn while another is in the own seat. */
  seatNow(seat: Who): Who {
    if (seat === this.watched) return "own";

    return seat === "own" ? (this._swapped ?? seat) : seat;
  }

  /**
   * Has each jet in its own seat again, for where it is now to be put there.
   * @hot
   */
  giveBack(jets: ShownJets): void {
    if (this._swapped !== null) this._swap(jets, this._swapped);
    this._swapped = null;
  }

  /**
   * Goes on by a frame, once the jets are where they are now.
   * @hot
   */
  advance(jets: ShownJets, view: View, side: Side, seconds: number): void {
    const { own } = jets;

    this._seconds += seconds;
    if (this.watched === null) this._place.copy(own.position);
    if (this._isNextWanted) this._goOn(jets);
    if (this._seconds >= LOOKS_BACK_SECONDS) {
      this._choose(jets, view, side, seconds);
    }
    this._take(jets);
    if (this.watched !== null) this._place.copy(own.position);
  }

  /**
   * Puts the one that is watched into the own seat.
   * @hot
   */
  protected _take(jets: ShownJets): void {
    const { watched, isApart } = this;
    const { own } = jets;

    if (watched === null) {
      own.isSeen = false;
      own.isFiring = false;
    } else if (isApart && watched !== "own") {
      this._swap(jets, watched);
      this._swapped = watched;
    } else if (!isApart) {
      own.copy(jets[watched]);
      // It is drawn once
      jets[watched].isSeen = false;
    }
  }

  /** @hot */
  protected _swap(jets: ShownJets, who: Who): void {
    this._between.copy(jets.own);
    jets.own.copy(jets[who]);
    jets[who].copy(this._between);
  }

  /** The seats that somebody else may be in. */
  protected get _seats(): readonly Who[] {
    return this.isApart ? SEATS : OTHERS;
  }

  protected _goOn(jets: ShownJets): void {
    const { watched, _seats: seats } = this;
    const from = watched === null ? -1 : seats.indexOf(watched);

    this._isNextWanted = false;
    // The first press only ends the look back
    if (this._seconds < LOOKS_BACK_SECONDS) {
      this._seconds = LOOKS_BACK_SECONDS;

      return;
    }
    for (let step = 1; step <= seats.length; step += 1) {
      const who = seats[(from + step) % seats.length]!;

      if (who !== watched && jets[who].isSeen) {
        this._watch(who);

        return;
      }
    }
  }

  protected _watch(who: Who | null): void {
    this.watched = who;
    this._lostSeconds = 0;
  }

  /**
   * Stays with the jet for as long as it flies, and for a moment after. The next
   * is a friend's, or else the nearest.
   * @hot
   */
  protected _choose(
    jets: ShownJets,
    { others }: View,
    side: Side,
    seconds: number,
  ): void {
    if (this.watched !== null) {
      if (jets[this.watched].isSeen) return;

      this._lostSeconds += seconds;
      if (this._lostSeconds < LINGERS_SECONDS) return;
    }

    const friend = this._friend(others);
    const next = friend ? seatAt(friend.id, side) : this._nearest(jets);

    // The last wreck is looked at for as long as there is nobody else
    if (next !== null) this._watch(next);
  }

  /** @hot */
  protected _friend(others: readonly OtherJet[]): OtherJet | null {
    for (const other of others) if (other.isFriend) return other;

    return null;
  }

  protected _nearest(jets: ShownJets): Who | null {
    let nearest: Who | null = null;
    let least = Infinity;

    for (const who of this._seats) {
      const meters = jets[who].position.distanceTo(this._place);

      if (!jets[who].isSeen || meters >= least) continue;

      nearest = who;
      least = meters;
    }

    return nearest;
  }
}
