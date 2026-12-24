import { useEffect } from "react";
import { currentRoute, navigate, parentPath } from "@/router";
import { findCommand, typeInto } from "./commands";
import type { Console } from "./Console";

const LINE_UNITS = 60;
const PAGE_UNITS = 420;

const actions = new Map<string, (screen: Console) => void>([
  ["ArrowDown", (screen) => screen.focusNext(1)],
  ["ArrowUp", (screen) => screen.focusNext(-1)],
  ["ArrowRight", (screen) => screen.scrollBy(LINE_UNITS)],
  ["ArrowLeft", (screen) => screen.scrollBy(-LINE_UNITS)],
  ["PageDown", (screen) => screen.scrollBy(PAGE_UNITS)],
  ["PageUp", (screen) => screen.scrollBy(-PAGE_UNITS)],
  [
    "Enter",
    (screen) => {
      const command = findCommand(screen.query);

      if (command) navigate(command.path);
      else screen.focused?.activate();
    },
  ],
  [
    "Escape",
    (screen) => {
      if (screen.query === "") navigate(parentPath(currentRoute()));
      else screen.type("");
    },
  ],
]);

const PRESSES = new Set(["Enter", " "]);

/**
 * Whether a key is for the page and not the console: a shortcut, a field's,
 * or the press of the link or button that has the focus.
 */
const isForPage = (event: KeyboardEvent): boolean => {
  const target = event.target as Element | null;

  return (
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    target?.closest?.("input, select, textarea") != null ||
    (PRESSES.has(event.key) && target?.closest?.("a, button") != null)
  );
};

/** Takes the focus off the link that led here, for Enter to be the console's. */
const takeFocus = (): void => (document.activeElement as HTMLElement).blur();

/** Gives a console the keyboard while it is the one being read. */
export const useConsoleKeys = (screen: Console, isListening: boolean): void => {
  useEffect(() => {
    if (!isListening) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (isForPage(event)) return;

      const action = actions.get(event.key);

      if (action) {
        takeFocus();
        action(screen);
        event.preventDefault();

        return;
      }

      const query = typeInto(screen.query, event.key);

      if (query === screen.query) return;

      takeFocus();
      screen.type(query);
      // The space bar and the slash would otherwise scroll and search the page
      if (event.key === " " || event.key === "/") event.preventDefault();
    };

    addEventListener("keydown", onKeyDown);

    return () => removeEventListener("keydown", onKeyDown);
  }, [screen, isListening]);
};
