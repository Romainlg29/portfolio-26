import { turnOf } from "@/dogfight/input/turnOf";
import type { Board, Heard } from "./board";

const LETTER = /^[a-z\d_-]$/i;
const EDITS: ReadonlySet<string> = new Set(["Backspace", "Enter"]);

const swallow = (event: Event): void => {
  event.preventDefault();
  event.stopImmediatePropagation();
};

const isOnKey = ({ target }: Event): boolean =>
  target instanceof Element && target.closest("button, input") !== null;

/** What is written, and what corrects it. Shortcuts stay the browser's. */
const isWriting = (event: KeyboardEvent): boolean => {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (LETTER.test(event.key)) return true;

  // Enter on a key is for that key
  return EDITS.has(event.code) && !(event.code === "Enter" && isOnKey(event));
};

const hearLetters = (
  hear: (heard: Heard) => void,
  signal: AbortSignal,
): void => {
  addEventListener(
    "keydown",
    (event) => {
      if (!isWriting(event)) return;

      swallow(event);
      hear({ code: event.code, text: event.key });
    },
    { capture: true, signal },
  );
  addEventListener(
    "paste",
    (event) => {
      const text = event.clipboardData?.getData("text/plain") ?? "";

      swallow(event);
      hear({ code: "Paste", text });
    },
    { capture: true, signal },
  );
};

/**
 * Hears each key let go of that was heard to go down. What went down last is
 * let go of after the listening has ended, and is not for the page either.
 */
const createLifts = (hear: (heard: Heard) => void, signal: AbortSignal) => {
  const down = new Set<string>();
  const stop = (): void => {
    if (signal.aborted && down.size === 0) {
      removeEventListener("keyup", lift, true);
      removeEventListener("blur", forget);
    }
  };
  const lift = (event: KeyboardEvent): void => {
    if (!down.delete(event.code)) return;

    swallow(event);
    if (signal.aborted) stop();
    else hear({ code: event.code, text: "", isLift: true });
  };
  const forget = (): void => {
    down.clear();
    stop();
  };

  addEventListener("keyup", lift, true);
  addEventListener("blur", forget);
  signal.addEventListener("abort", stop);

  return down;
};

/** Tab still goes through the keys. A left click presses what it is on. */
const hearAnything = (
  hear: (heard: Heard) => void,
  signal: AbortSignal,
): void => {
  const options = { capture: true, passive: false, signal } as const;
  const down = createLifts(hear, signal);

  addEventListener(
    "keydown",
    (event) => {
      if (event.code === "Tab") return;

      swallow(event);
      if (event.repeat) return;
      down.add(event.code);
      hear({ code: event.code, text: event.key });
    },
    options,
  );
  addEventListener(
    "mousedown",
    (event) => {
      if (event.button === 0) return;

      swallow(event);
      hear({ code: `Mouse${event.button}`, text: "" });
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

      swallow(event);
      if (turned === 0) return;

      hear({ code: turned < 0 ? "WheelUp" : "WheelDown", text: "" });
    },
    options,
  );
};

/**
 * Has a board hear the keyboard before the page or the jet does.
 * @returns How to stop
 */
export const listenToKeys = (
  listens: NonNullable<Board["listens"]>,
  hear: (heard: Heard) => void,
): (() => void) => {
  const listening = new AbortController();

  if (listens === "letters") hearLetters(hear, listening.signal);
  else hearAnything(hear, listening.signal);

  return () => listening.abort();
};
