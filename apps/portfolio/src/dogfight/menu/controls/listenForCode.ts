import type { Modifier } from "../../input/bindings";
import { PressReader } from "../../input/PressReader";
import { turnOf } from "../../input/turnOf";

type Heard = {
  onCode: (press: string) => void;
  /** A modifier is down, and may be all or have more to come */
  onHeld: (held: ReadonlySet<Modifier>) => void;
  /** Delete takes the key off */
  onRemove: () => void;
  onCancel: () => void;
};

const swallow = (event: Event): void => {
  event.preventDefault();
  event.stopImmediatePropagation();
};

/** What comes after a press that was heard is not for the page either. */
const swallowClick = (): void =>
  addEventListener("click", swallow, { capture: true, once: true });

/** Space presses a button as it is let go of. */
const swallowLift = (pressed: string): void => {
  const lift = (event: KeyboardEvent): void => {
    if (event.code !== pressed) return;

    swallow(event);
    removeEventListener("keyup", lift, true);
  };

  addEventListener("keyup", lift, true);
};

type Listening = Heard & {
  reader: PressReader;
  options: { capture: true; passive: false; signal: AbortSignal };
};

const listenToKeys = ({
  reader,
  options,
  onCode,
  onHeld,
  onRemove,
  onCancel,
}: Listening): void => {
  addEventListener(
    "keydown",
    (event) => {
      const { code } = event;

      if (code === "Tab") {
        onCancel();

        return;
      }

      swallow(event);
      if (event.repeat) return;

      const isAlone = reader.held.size === 0;
      const press = reader.down(code);

      if (code === "Escape") onCancel();
      else if (isAlone && (code === "Delete" || code === "Backspace")) {
        onRemove();
      } else if (press !== null) onCode(press);
      else {
        onHeld(reader.held);

        return;
      }
      swallowLift(code);
    },
    options,
  );
  addEventListener(
    "keyup",
    (event) => {
      const press = reader.up(event.code);

      if (press === null) return;

      swallow(event);
      onCode(press);
    },
    options,
  );
};

const listenToMouse = (
  waiting: HTMLElement,
  { reader, options, onCode, onCancel }: Listening,
): void => {
  const isOnIt = ({ target }: Event): boolean =>
    target instanceof Node && waiting.contains(target);

  addEventListener(
    "mousedown",
    (event) => {
      if (!isOnIt(event)) {
        onCancel();

        return;
      }

      swallow(event);
      if (event.button === 0) swallowClick();

      const press = reader.whole(`Mouse${event.button}`);

      if (press !== null) onCode(press);
      // The menu of a right click comes after this has stopped
      addEventListener("contextmenu", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("contextmenu", swallow, true), 500);
    },
    options,
  );
  addEventListener(
    "wheel",
    (event) => {
      const turned = turnOf(event);

      if (!isOnIt(event) || turned === 0) return;

      const press = reader.whole(turned < 0 ? "WheelUp" : "WheelDown");

      swallow(event);
      if (press !== null) onCode(press);
    },
    options,
  );
};

/**
 * Waits for the next key, click or turn of the wheel, with what is held, before
 * the page or the jet hears it. The mouse counts on the key that waits only: a
 * click elsewhere gives up. Returns how to stop.
 */
export const listenForCode = (
  waiting: HTMLElement,
  heard: Heard,
): (() => void) => {
  const stopping = new AbortController();
  const listening: Listening = {
    ...heard,
    reader: new PressReader(),
    options: { capture: true, passive: false, signal: stopping.signal },
  };

  listenToKeys(listening);
  listenToMouse(waiting, listening);

  return () => stopping.abort();
};
