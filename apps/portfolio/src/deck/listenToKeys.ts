import type { Board, Heard } from "./board";

const LETTER = /^[a-z\d]$/i;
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

/** Tab still goes through the keys. A left click presses what it is on. */
const hearAnything = (
  hear: (heard: Heard) => void,
  signal: AbortSignal,
): void => {
  const options = { capture: true, passive: false, signal } as const;

  addEventListener(
    "keydown",
    (event) => {
      if (event.code === "Tab") return;

      swallow(event);
      if (event.repeat) return;
      // A button is pressed as the space bar is let go of
      addEventListener("keyup", swallow, { capture: true, once: true });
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
      swallow(event);
      if (event.deltaY === 0) return;

      hear({ code: event.deltaY < 0 ? "WheelUp" : "WheelDown", text: "" });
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
