import type { Combat } from "../combat/Combat";
import { type Airframe, isLost, type Part, PARTS } from "../combat/parts";
import type { FightEvent, Side } from "../net/messages";
import type { Scope, Spot } from "./Scope";

const GUN_SECONDS = 0.18;
const MISSILE_SECONDS = 1.4;
/** From the other jet's box out, and as long as the lines are. */
const INNER = 24;
const OUTER = 35;
/** A fresh mark stands wider, and closes in. */
const SPREAD = 14;

/** What to say once that part of the other jet is gone. */
const LOSSES: Readonly<Record<Part, string>> = {
  leftWing: "WING OFF",
  rightWing: "WING OFF",
  leftEngine: "ENGINE OUT",
  rightEngine: "ENGINE OUT",
  nose: "RADAR OUT",
};

const spot: Spot = { x: 0, y: 0, isAhead: false };

/** Says that a round or a missile of the visitor's has struck. */
export class HitMark {
  protected _secondsLeft = 0;
  protected _lasts = GUN_SECONDS;
  /** What it says under the mark, if it says anything */
  protected _word: string | null = null;
  /** What the other jet had already lost */
  protected readonly _lost = new Set<Part>();

  take(event: FightEvent, side: Side): void {
    if (event.type !== "hit" || event.on === side) return;

    const isGun = event.weapon === "gun";

    // A round does not take away what a missile has to say
    if (isGun && this._secondsLeft > GUN_SECONDS) return;

    this._show(isGun ? null : "HIT");
  }

  /**
   * Looks whether the other jet has lost something since, and says so.
   * @hot
   */
  watch(airframe: Airframe): void {
    for (const part of PARTS) {
      if (!isLost(airframe, part) || this._lost.has(part)) continue;

      this._lost.add(part);
      this._show(LOSSES[part]);
    }
  }

  reset(): void {
    this._secondsLeft = 0;
    this._lost.clear();
  }

  /** @hot */
  advance(seconds: number): void {
    this._secondsLeft = Math.max(this._secondsLeft - seconds, 0);
  }

  /** With a word it stays long enough to be read. */
  protected _show(word: string | null): void {
    this._word = word;
    this._lasts = word === null ? GUN_SECONDS : MISSILE_SECONDS;
    this._secondsLeft = this._lasts;
  }

  /** On the other jet, or in the middle when it is out of the picture. */
  paint(scope: Scope, { view, toFoe }: Combat): void {
    if (this._secondsLeft === 0) return;

    const { middleX, middleY, scale } = scope;

    if (view?.foe) scope.spotOf(toFoe, spot);
    if (!view?.foe || !scope.isOnPicture(spot, OUTER * scale)) {
      spot.x = middleX;
      spot.y = middleY;
    }

    const { x, y } = spot;
    const share = this._secondsLeft / this._lasts;
    const spread = SPREAD * Math.max(share * 4 - 3, 0);
    const inner = (INNER + spread) * Math.SQRT1_2 * scale;
    const outer = (OUTER + spread) * Math.SQRT1_2 * scale;

    for (const across of [-1, 1]) {
      for (const down of [-1, 1]) {
        scope.line(
          [
            x + across * inner,
            y + down * inner,
            x + across * outer,
            y + down * outer,
          ],
          "bright",
          3,
        );
      }
    }
    if (this._word === null) return;

    scope.text(
      this._word,
      { x, y: y + 48 * scale },
      { size: 18, ink: "bright", align: "center" },
    );
  }
}
