import {
  partOf,
  sideOf,
  type WornButton,
  wornButtons,
} from "@/dogfight/input/wornBindings";
import { hearWornPress, isWornPressAsked } from "@/deck/wornKeys";
import { BUTTONS, HELD_MILLISECONDS, isDown, pulse } from "./gamepad";
import type { HandSide } from "./SeatGrips";

type Sources = Readonly<Record<HandSide, { source: XRInputSource | null }>>;

/** The triggers point and press, also at the page that asks. */
const HEARD: readonly WornButton[] = wornButtons.filter(
  (button) => partOf(button) !== "trigger",
);

const HEARD_PULSE = { strength: 0.5, milliseconds: 30 };

/**
 * Hears which button the pilot means, while the page that changes them asks for
 * one (`deck/wornKeys`): a tap as it is let go of, or one that is held.
 */
export class ButtonEar {
  /** What was already down as it was asked, and so is not meant */
  protected readonly _ignored = new Set<WornButton>();
  /** Since when a button is down */
  protected readonly _since = new Map<WornButton, number>();
  protected _isListening = false;

  /**
   * Takes in the buttons, once a frame.
   * @returns Whether they are its own now, and nobody else's
   * @hot
   */
  listen(hands: Sources, milliseconds: number): boolean {
    if (!isWornPressAsked()) {
      this._isListening = false;

      return false;
    }
    if (!this._isListening) this._begin(hands);
    for (const button of HEARD) this._hear(button, hands, milliseconds);

    return true;
  }

  protected _begin(hands: Sources): void {
    this._isListening = true;
    this._since.clear();
    this._ignored.clear();
    for (const button of HEARD) {
      if (isDown(hands[sideOf(button)].source, BUTTONS[partOf(button)])) {
        this._ignored.add(button);
      }
    }
  }

  /** @hot */
  protected _hear(
    button: WornButton,
    hands: Sources,
    milliseconds: number,
  ): void {
    const { source } = hands[sideOf(button)];
    const since = this._since.get(button);

    // One that drops out has let go of nothing
    if (!source) this._since.delete(button);
    else if (isDown(source, BUTTONS[partOf(button)])) {
      if (this._ignored.has(button)) return;
      if (since === undefined) this._since.set(button, milliseconds);
      else if (milliseconds - since >= HELD_MILLISECONDS) {
        this._tell(button, "held", source);
      }
    } else {
      this._ignored.delete(button);
      if (since !== undefined) this._tell(button, "tap", source);
    }
  }

  protected _tell(
    button: WornButton,
    way: "tap" | "held",
    source: XRInputSource,
  ): void {
    this._since.delete(button);
    // It can be asked for another, while this one is still down
    if (way === "held") this._ignored.add(button);
    pulse(source, HEARD_PULSE.strength, HEARD_PULSE.milliseconds);
    // Two at once are one after the other: the first may have been all
    if (isWornPressAsked()) hearWornPress({ button, way });
  }
}
