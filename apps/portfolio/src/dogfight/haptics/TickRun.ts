/** As close as ticks follow each other to be felt as one buzz. */
const BUZZ_MILLISECONDS = 26;
/** A tick that could not be made by then would be about something past. */
const LATE_MILLISECONDS = 400;

/**
 * When to tick for a pattern of milliseconds on, off, on and so on: at least
 * once for each time it is on.
 */
export const ticksOf = (pattern: readonly number[]): number[] => {
  const ticks: number[] = [];
  let begin = 0;

  pattern.forEach((length, place) => {
    if (place % 2 === 0) {
      for (let at = 0; at < length; at += BUZZ_MILLISECONDS) {
        ticks.push(begin + at);
      }
    }
    begin += length;
  });

  return ticks;
};

/**
 * What a phone that can only tick still has to say. It cannot tick when it
 * wants to: whoever is allowed one asks here whether one is due.
 */
export class TickRun {
  protected _due: number[] = [];

  /** Takes the place of what was still to be felt. An empty one ends it. */
  play(pattern: readonly number[], milliseconds: number): void {
    this._due = ticksOf(pattern).map((at) => milliseconds + at);
  }

  /** Whether to tick now. Those that were missed are made up for by one. */
  take(milliseconds: number): boolean {
    const missed = this._due.filter((at) => at <= milliseconds);

    this._due = this._due.slice(missed.length);

    return missed.some((at) => milliseconds - at <= LATE_MILLISECONDS);
  }
}
