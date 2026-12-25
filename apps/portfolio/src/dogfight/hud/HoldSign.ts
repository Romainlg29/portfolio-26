import type { View } from "../net/messages";
import type { Scope } from "./Scope";

const FREE_SECONDS = 2;

/** Says that nobody can fire yet, and then for a moment that they can. */
export class HoldSign {
  protected _isHeld = false;
  protected _secondsLeft = 0;

  reset(): void {
    this._isHeld = false;
    this._secondsLeft = 0;
  }

  /** @hot */
  advance({ holdSeconds }: View, seconds: number): void {
    const isHeld = holdSeconds !== null;

    this._secondsLeft =
      this._isHeld && !isHeld
        ? FREE_SECONDS
        : Math.max(this._secondsLeft - seconds, 0);
    this._isHeld = isHeld;
  }

  paint(scope: Scope, { holdSeconds }: View): void {
    const { middleX, middleY, scale } = scope;
    const at = { x: middleX, y: middleY - 88 * scale };

    if (holdSeconds !== null) {
      scope.text(`HOLD FIRE ${Math.ceil(holdSeconds)}`, at, {
        size: 18,
        align: "center",
      });
    } else if (this._secondsLeft > 0) {
      scope.text("FIGHT'S ON", at, {
        size: 20,
        ink: "bright",
        align: "center",
      });
    }
  }
}
