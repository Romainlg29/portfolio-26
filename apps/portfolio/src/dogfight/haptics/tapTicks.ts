import { createSwitch } from "./createSwitch";
import type { TakeTick } from "./holdTicks";

/** Safari lets a page flip a switch for so long after a tap. */
const LEAVE_MILLISECONDS = 850;
const STEP_MILLISECONDS = 26;
/** A finger that went farther has dragged, and Safari gives nothing for it. */
const TAP_PIXELS = 10;

type Finger = Readonly<{ x: number; y: number }>;

/**
 * Tells a tap that Safari takes for one: a finger alone, that stays in place.
 * Nothing done with another finger down counts.
 */
export class LoneTap {
  protected _from: Finger | null = null;

  /** @param fingers How many are down, this one too */
  begin(fingers: number, finger: Finger): void {
    this._from = fingers === 1 ? finger : null;
  }

  /** @param fingers How many are still down */
  end(fingers: number, { x, y }: Finger): boolean {
    const from = this._from;

    this._from = null;

    return (
      fingers === 0 &&
      from !== null &&
      Math.hypot(x - from.x, y - from.y) <= TAP_PIXELS
    );
  }
}

const placeOf = ({ changedTouches: [touch] }: TouchEvent): Finger => ({
  x: touch?.clientX ?? 0,
  y: touch?.clientY ?? 0,
});

/** Has an iPhone tick for a moment after each tap on what is in here. */
export const tapTicks = (host: HTMLElement, take: TakeTick) => {
  const tap = new LoneTap();
  const label = document.createElement("label");
  let timers: ReturnType<typeof setTimeout>[] = [];

  // It has to be the label that is clicked, and neither has to be in the page
  label.append(createSwitch());

  const tick = (): void => {
    if (take(performance.now())) label.click();
  };
  const stop = (): void => {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  };
  const onStart = (event: TouchEvent): void =>
    tap.begin(event.touches.length, placeOf(event));
  const onEnd = (event: TouchEvent): void => {
    if (!tap.end(event.touches.length, placeOf(event))) return;
    // A long press is no tap either
    if (!navigator.userActivation.isActive) return;

    stop();
    // All are set now: Safari's leave goes with a timer, but not on to the next
    for (let at = 0; at <= LEAVE_MILLISECONDS; at += STEP_MILLISECONDS) {
      timers.push(setTimeout(tick, at));
    }
  };

  host.addEventListener("touchstart", onStart, { passive: true });
  host.addEventListener("touchend", onEnd, { passive: true });

  return () => {
    stop();
    host.removeEventListener("touchstart", onStart);
    host.removeEventListener("touchend", onEnd);
  };
};
