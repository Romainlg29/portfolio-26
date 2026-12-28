import { canBind, type Modifier, modifierOf, writePress } from "./bindings";

/**
 * Makes one press of the keys that go down and up while a binding is chosen:
 * `Alt+KeyX`, or `AltLeft` where Alt is let go of with nothing pressed. It goes
 * by codes alone, so they can come from another page.
 */
export class PressReader {
  /** The modifiers that are down, by their codes */
  protected readonly _down = new Set<string>();

  /** What is held so far, to be shown while the rest is waited for. */
  get held(): ReadonlySet<Modifier> {
    return new Set(
      [...this._down]
        .map((code) => modifierOf(code))
        .filter((modifier) => modifier !== null),
    );
  }

  /** Returns the press once it is whole. */
  down(code: string): string | null {
    if (modifierOf(code) !== null) {
      this._down.add(code);

      return null;
    }

    return this.whole(code);
  }

  up(code: string): string | null {
    return this._down.delete(code) && canBind(code) ? code : null;
  }

  /** The same for a button or the wheel, which are not let go of first. */
  whole(code: string): string | null {
    const press = writePress(code, this.held);

    return canBind(press) ? press : null;
  }
}
