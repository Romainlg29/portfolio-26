import type { Moment } from "../Moment";
import { Duel } from "./Duel";
import { type Tip, TIPS } from "./tips";

/** How long a moment has to last before it is worth a word. */
const LASTS_SECONDS = 0.6;
/** How long a tip is there to be read. */
export const TIP_SECONDS = 5;
/** And how long nothing is said after it, or the same again. */
const QUIET_SECONDS = 6;
const SAME_AGAIN_SECONDS = 40;

/** What is known of one tip in this fight. */
type Told = { tip: Tip; fitsSeconds: number; restSeconds: number };

/**
 * Looks on at a fight against a bot, and says which move of the school would do now. It
 * knows only what the pilot's own sensors see, and says little.
 */
export class Coach {
  /** What is said, or null while there is nothing to say */
  tip: Tip | null = null;
  secondsLeft = 0;

  protected readonly _duel = new Duel();
  protected _quietSeconds = 0;
  protected readonly _told: readonly Told[] = TIPS.map((tip) => ({
    tip,
    fitsSeconds: 0,
    restSeconds: 0,
  }));

  reset(): void {
    this.hush();
    this._duel.reset();
    this._quietSeconds = 0;
    for (const told of this._told) {
      told.fitsSeconds = 0;
      told.restSeconds = 0;
    }
  }

  /** Takes back what is said, as when the pilot wants no coach any more. */
  hush(): void {
    this.tip = null;
    this.secondsLeft = 0;
  }

  /** @hot */
  advance(moment: Moment, seconds: number): void {
    this._duel.read(moment, seconds);
    this._quietSeconds -= seconds;
    if (this.tip) {
      this.secondsLeft -= seconds;
      if (this.secondsLeft <= 0) this.hush();
    }

    let next: Told | null = null;

    for (const told of this._told) {
      const fits = told.tip.isTime(moment, this._duel);

      told.restSeconds -= seconds;
      told.fitsSeconds = fits ? told.fitsSeconds + seconds : 0;
      if (next === null && this._isDue(told)) next = told;
    }
    if (next) this._say(next);
  }

  protected _isDue({ tip, fitsSeconds, restSeconds }: Told): boolean {
    if (fitsSeconds < LASTS_SECONDS || restSeconds > 0) return false;
    if (tip.isUrgent === true) return this.tip?.isUrgent !== true;

    return this._quietSeconds <= 0;
  }

  protected _say(told: Told): void {
    this.tip = told.tip;
    this.secondsLeft = TIP_SECONDS;
    this._quietSeconds = TIP_SECONDS + QUIET_SECONDS;
    told.restSeconds = SAME_AGAIN_SECONDS;
  }
}
