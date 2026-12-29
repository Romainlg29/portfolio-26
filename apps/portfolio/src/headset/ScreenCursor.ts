import type { CockpitScreen, ScreenPoint } from "@/jet/cockpit/screens";
import { CONSOLE_WIDTH } from "@/consoles/regions";
import { cockpitInReach } from "./cockpitInReach";

/** How far a thumb pushed all the way has it go, in the screen's units. */
const UNITS_A_SECOND = 480;
/** So far it stays from the screen's edges, to be seen whole. */
const EDGE_UNITS = 6;

/** Off the glass. */
const NOWHERE = [-1, -1] as const;

/** Which way a thumb pushes, -1 to 1: to the right, and back. */
export type Push = Readonly<{ across: number; down: number }>;

const within = (units: number, length: number): number =>
  Math.min(Math.max(units, EDGE_UNITS), length - EDGE_UNITS) / length;

/**
 * The mark on the wide screen that a pilot moves by the thumb of the hand on the
 * throttle, and presses, for what is on the screen to be picked with both hands
 * on the levers. It stays where it was put until the throttle is held again.
 */
export class ScreenCursor {
  protected _across = 0.5;
  protected _down = 0.5;
  protected _point: ScreenPoint | null = null;

  /** Where it is, or null while it is not there. */
  get point(): ScreenPoint | null {
    return this._point;
  }

  /**
   * Goes on by a thumb.
   * @param push Null while no hand has it, which takes it off the screen
   * @hot
   */
  follow(push: Push | null, seconds: number): void {
    const screen = push && cockpitInReach()?.markedScreen;

    if (!push || !screen) {
      this.hide();

      return;
    }

    if (this._point?.screen !== screen) this._comeTo(screen);

    const step = UNITS_A_SECOND * seconds;
    const point = this._point!;
    const { height } = screen.console;

    this._across = within(
      this._across * CONSOLE_WIDTH + push.across * step,
      CONSOLE_WIDTH,
    );
    this._down = within(this._down * height + push.down * step, height);
    point.across = this._across;
    point.down = this._down;
    screen.mark?.set(this._across, this._down);
  }

  /**
   * Presses what it is on.
   * @returns Whether there was something
   */
  press(): boolean {
    const aim = cockpitInReach();
    const { _point: point } = this;

    if (!aim || !point || !aim.regionAt(point)) return false;

    aim.pressScreen(point);

    return true;
  }

  /** A screen that is made anew, as one sharper, has no mark on it yet. */
  protected _comeTo(screen: CockpitScreen): void {
    this.hide();
    this._point = { screen, across: this._across, down: this._down };
  }

  /** Takes it off the screen. */
  hide(): void {
    this._point?.screen.mark?.set(...NOWHERE);
    this._point = null;
  }
}
