import type { Caution } from "../hud/cautions";

const WARNING_REPEATS = 4;
const SECONDS_BETWEEN_WARNINGS = 1.2;

/** The tone that begins now. */
export type Alert = "caution" | "warning";

/**
 * When the tones of the caution panel sound: once for a new caution, a few
 * times for a new warning, and then not before there is something new.
 */
export class Annunciator {
  /** What was told of in this fight. What comes and goes is not told again */
  protected readonly _told = new Set<string>();
  protected _repeatsLeft = 0;
  protected _untilNext = 0;

  reset(): void {
    this._told.clear();
    this._repeatsLeft = 0;
    this._untilNext = 0;
  }

  /** Goes on by a moment. Returns the tone to begin, if any. */
  advance(cautions: readonly Caution[], seconds: number): Alert | null {
    const isNewWarning = this._learn(cautions, "warning");
    const isNewCaution = this._learn(cautions, "caution");

    this._untilNext -= seconds;
    if (isNewWarning) {
      this._repeatsLeft = WARNING_REPEATS;
      this._untilNext = Math.min(this._untilNext, 0);
    } else if (!cautions.some(({ level }) => level === "warning")) {
      this._repeatsLeft = 0;
    }
    if (this._repeatsLeft > 0) {
      if (this._untilNext > 0) return null;

      this._repeatsLeft -= 1;
      this._untilNext = SECONDS_BETWEEN_WARNINGS;

      return "warning";
    }

    return isNewCaution ? "caution" : null;
  }

  /** Whether any of this level was not told of yet. All are from now on. */
  protected _learn(
    cautions: readonly Caution[],
    level: Caution["level"],
  ): boolean {
    let isNew = false;

    for (const caution of cautions) {
      const key = `${caution.word} ${level}`;

      if (caution.level !== level || this._told.has(key)) continue;

      this._told.add(key);
      isNew = true;
    }

    return isNew;
  }
}
