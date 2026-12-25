import { isFireHeld } from "../combat/isFireHeld";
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
  advance(view: View, seconds: number): void {
    const isHeld = isFireHeld(view);

    this._secondsLeft =
      this._isHeld && !isHeld
        ? FREE_SECONDS
        : Math.max(this._secondsLeft - seconds, 0);
    this._isHeld = isHeld;
  }

  paint(scope: Scope, view: View): void {
    const { middleX, middleY, scale } = scope;
    const at = { x: middleX, y: middleY - 88 * scale };

    if (isFireHeld(view)) {
      scope.text("HOLD FIRE", at, {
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
