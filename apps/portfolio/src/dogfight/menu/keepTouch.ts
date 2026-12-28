import { TICK_CLASS } from "../haptics/holdTicks";

const isTickSwitch = (target: EventTarget | null): boolean =>
  target !== null && "className" in target && target.className === TICK_CLASS;

const keep = (event: Event): void => {
  // The switch of `HoldTicks` keeps it too, and only ticks if it is left to
  if (isTickSwitch(event.target)) return;
  if (event.cancelable) event.preventDefault();
};

/**
 * As a `ref`: a finger that comes down there is the page's, and not the
 * browser's to swipe, scroll or zoom with. React only listens passively.
 */
export const keepTouch = (element: EventTarget | null) => {
  element?.addEventListener("touchstart", keep, { passive: false });

  return () => element?.removeEventListener("touchstart", keep);
};
