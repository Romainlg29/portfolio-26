import { canBind } from "../../input/bindings";

type Heard = {
  onCode: (code: string) => void;
  /** Delete takes the key off */
  onRemove: () => void;
  onCancel: () => void;
};

const swallow = (event: Event): void => {
  event.preventDefault();
  event.stopImmediatePropagation();
};

/** What comes after a press that was heard is not for the page either. */
const swallowNext = (type: "keyup" | "click"): void =>
  addEventListener(type, swallow, { capture: true, once: true });

/**
 * Waits for the next key, click or turn of the wheel, before the page or the
 * jet hears it. The mouse counts on the key that waits only: a click elsewhere
 * gives up. Returns how to stop.
 */
export const listenForCode = (
  waiting: HTMLElement,
  { onCode, onRemove, onCancel }: Heard,
): (() => void) => {
  const listening = new AbortController();
  const options = {
    capture: true,
    passive: false,
    signal: listening.signal,
  } as const;
  const isOnIt = ({ target }: Event): boolean =>
    target instanceof Node && waiting.contains(target);

  addEventListener(
    "keydown",
    (event) => {
      const { code } = event;

      if (code === "Tab") {
        onCancel();

        return;
      }

      swallow(event);
      if (code === "Escape") onCancel();
      else if (code === "Delete" || code === "Backspace") onRemove();
      else if (canBind(code)) onCode(code);
      else return;
      // Space presses a button as it is let go of
      swallowNext("keyup");
    },
    options,
  );
  addEventListener(
    "mousedown",
    (event) => {
      if (!isOnIt(event)) {
        onCancel();

        return;
      }

      swallow(event);
      if (event.button === 0) swallowNext("click");
      onCode(`Mouse${event.button}`);
      // The menu of a right click comes after this has stopped
      addEventListener("contextmenu", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("contextmenu", swallow, true), 500);
    },
    options,
  );
  addEventListener(
    "wheel",
    (event) => {
      if (!isOnIt(event) || event.deltaY === 0) return;

      swallow(event);
      onCode(event.deltaY < 0 ? "WheelUp" : "WheelDown");
    },
    options,
  );

  return () => listening.abort();
};
