import type { FightEvent, Side } from "../net/messages";

/** What one fight came to for the visitor, as the analytics name it. */
export type Tally = {
  /** Rounds that went into the other jet */
  gun_hits: number;
  long_range_launched: number;
  long_range_hits: number;
  short_range_launched: number;
  short_range_hits: number;
  flares: number;
  hits_taken: number;
};

const none = (): Tally => ({
  gun_hits: 0,
  long_range_launched: 0,
  long_range_hits: 0,
  short_range_launched: 0,
  short_range_hits: 0,
  flares: 0,
  hits_taken: 0,
});

const NAMES = {
  gun: "gun",
  longRange: "long_range",
  shortRange: "short_range",
} as const;

/** Counts what a fight's events say of the visitor. */
export class FightTally {
  protected _counts = none();

  read(): Readonly<Tally> {
    return this._counts;
  }

  clear(): void {
    this._counts = none();
  }

  /** @param side The visitor's */
  take(event: FightEvent, side: Side): void {
    const { _counts: counts } = this;

    if (event.type === "hit") {
      if (event.on === side) counts.hits_taken += 1;
      else counts[`${NAMES[event.weapon]}_hits`] += 1;
    } else if (event.type === "launched") {
      if (event.by === side && event.weapon !== "gun") {
        counts[`${NAMES[event.weapon]}_launched`] += 1;
      }
    } else if (event.type === "decoyReleased" && event.by === side) {
      counts.flares += 1;
    }
  }
}
