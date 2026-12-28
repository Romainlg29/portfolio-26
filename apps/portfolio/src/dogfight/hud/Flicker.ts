import { AVIONICS_WEAK } from "./cautions";

/** One flicker: two dips, slow enough to harm nobody's eyes. */
const FLICKER_SECONDS = 0.8;
const DIPS = 2;
/** The display never gets fainter than this: it has to be read. */
const LEAST_STRENGTH = 0.45;
/** With bad avionics it also flickers by itself, now and then. */
const LEAST_WAIT_SECONDS = 6;
const MORE_WAIT_SECONDS = 8;

/** What bad avionics do to the head-up display: it dims for a moment. */
export class Flicker {
  protected _secondsLeft = 0;
  protected _wait = LEAST_WAIT_SECONDS;

  reset(): void {
    this._secondsLeft = 0;
    this._wait = LEAST_WAIT_SECONDS;
  }

  /** The jet was struck. It only shows where the avionics are bad. */
  strike(): void {
    if (this._secondsLeft === 0) this._secondsLeft = FLICKER_SECONDS;
  }

  /** @hot */
  advance(seconds: number): void {
    this._secondsLeft = Math.max(this._secondsLeft - seconds, 0);
    this._wait -= seconds;
    if (this._wait > 0) return;

    this._wait = LEAST_WAIT_SECONDS + Math.random() * MORE_WAIT_SECONDS;
    this.strike();
  }

  /**
   * How strongly to draw, up to 1.
   * @param avionics How whole they are, from 1 to 0
   * @hot
   */
  strengthOf(avionics: number): number {
    if (avionics >= AVIONICS_WEAK || this._secondsLeft === 0) return 1;

    const share = 1 - this._secondsLeft / FLICKER_SECONDS;
    const dip = Math.sin(share * Math.PI * DIPS) ** 2;

    return 1 - dip * (1 - LEAST_STRENGTH);
  }
}
