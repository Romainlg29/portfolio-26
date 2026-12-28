import { TOUCH_DRAG_PIXELS } from "./touches";

type Pressed = { pointerId: number; clientX: number; clientY: number };

/**
 * Has each press on the canvas end in a click of the pointer that pressed. A
 * headset's browser gives its ray a new number for each thing it does, and React
 * Three Fiber drops a click whose number is not the press's: things lit up under
 * the ray, and its trigger did nothing. The browser's own click is then left out.
 * @param canvas What is pressed
 * @param place What is round it, which hears of an event after the canvas has
 * @returns How to stop
 */
export const clickAsPressed = (
  canvas: EventTarget,
  place: EventTarget,
): (() => void) => {
  const listening = new AbortController();
  const { signal } = listening;
  let pressed: Pressed | null = null;
  let hasClicked = false;
  let own: Event | null = null;

  const press = (event: Event): void => {
    const { button, pointerId, clientX, clientY } = event as PointerEvent;

    pressed =
      event.target === canvas && button === 0
        ? { pointerId, clientX, clientY }
        : null;
    hasClicked = false;
  };
  const letGo = (event: Event): void => {
    const { clientX, clientY, pointerType } = event as PointerEvent;
    const start = pressed;

    pressed = null;
    if (!start) return;

    const moved = Math.hypot(clientX - start.clientX, clientY - start.clientY);

    if (moved > TOUCH_DRAG_PIXELS) return;

    // Where it was aimed at: a trigger that is pulled moves the ray
    own = new PointerEvent("click", {
      ...start,
      pointerType,
      bubbles: true,
      cancelable: true,
      detail: 1,
    });
    hasClicked = true;
    canvas.dispatchEvent(own);
  };
  const leaveOut = (event: Event): void => {
    if (event === own || !hasClicked || event.target !== canvas) return;

    event.stopImmediatePropagation();
  };

  place.addEventListener("pointerdown", press, { signal });
  place.addEventListener("pointerup", letGo, { signal });
  place.addEventListener("pointercancel", () => (pressed = null), { signal });
  place.addEventListener("click", leaveOut, { signal, capture: true });

  return () => listening.abort();
};
