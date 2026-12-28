import { createSwitch } from "./createSwitch";

/** Of the switch under a finger, for the styles and for who looks for it. */
export const TICK_CLASS = "touch-tick";
/** Safari only follows a finger on a switch once it has been there so long. */
const FOLLOWED_MILLISECONDS = 220;
/** Farther than any finger can be from where it came down. */
const ASIDE_PIXELS = 2000;

/** Whether a tick is due, asked each time that one can be made. */
export type TakeTick = (milliseconds: number) => boolean;

/** One finger on the switch, from when it comes down until it is lifted. */
export class SwitchHold {
  protected _beganAt = Infinity;
  protected _isRight = false;

  /** Where the switch goes, out from under the finger, which it still has. */
  begin(milliseconds: number): number {
    this._beganAt = milliseconds;
    this._isRight = true;

    return ASIDE_PIXELS;
  }

  /** Where it goes as the finger moves, or null to leave it where it is. */
  move(milliseconds: number, take: TakeTick): number | null {
    if (milliseconds - this._beganAt < FOLLOWED_MILLISECONDS) return null;
    if (!take(milliseconds)) return null;

    this._isRight = !this._isRight;

    return this._isRight ? ASIDE_PIXELS : -ASIDE_PIXELS;
  }
}

/**
 * Has an iPhone tick under a finger that is down and moves, with no leave
 * asked. Safari flips a switch when the finger that holds it gets to its other
 * side, and here the switch jumps to the other side of the finger.
 *
 * The finger's events go up to what the switch lies in, as if it was not there.
 */
export const holdTicks = (host: HTMLElement, take: TakeTick) => {
  let input = createSwitch();
  const hold = new SwitchHold();

  const place = (x: number | null): void => {
    if (x === null) return;

    input.style.transform = `translateX(${x}px)`;
    // Safari looks where it is right after this, and not at the next picture
    input.getBoundingClientRect();
  };
  const onStart = ({ targetTouches }: TouchEvent): void => {
    if (targetTouches.length === 1) place(hold.begin(performance.now()));
  };
  const onMove = (): void => place(hold.move(performance.now(), take));
  const onEnd = (event: TouchEvent): void => {
    // Lifted, it would flip once more, and Safari would go on to follow it
    if (event.cancelable) event.preventDefault();
    input.remove();
    input = add();
  };
  const add = (): HTMLInputElement => {
    const added = createSwitch();

    added.className = TICK_CLASS;
    added.addEventListener("touchstart", onStart, { passive: true });
    added.addEventListener("touchmove", onMove, { passive: true });
    added.addEventListener("touchend", onEnd, { passive: false });
    added.addEventListener("touchcancel", onEnd, { passive: false });
    host.append(added);

    return added;
  };

  input = add();

  return () => input.remove();
};
