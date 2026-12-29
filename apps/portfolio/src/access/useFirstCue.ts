import { useEffect } from "react";
import { firstPicture } from "@/loading/progress";
import { currentRoute, subscribeToRoute } from "@/router";
import { type OutlineName, traceOutlines, useOutlines } from "./outlined";

/** From the left of the picture to its right, more or less. */
const CUE: readonly OutlineName[] = ["projects", "aircraft", "button", "jet"];

/** The loading screen has faded by then. */
const WAIT_MILLISECONDS = 1100;

const SEEN = "outlines-seen";

const wasSeen = (): boolean => {
  try {
    return localStorage.getItem(SEEN) !== null;
  } catch {
    return false;
  }
};

const rememberSeen = (): void => {
  try {
    localStorage.setItem(SEEN, "");
  } catch {
    // It is shown once more the next time
  }
};

/** Whatever the visitor does first ends it. */
const DOINGS = ["pointerdown", "keydown", "wheel"] as const;

/**
 * Draws once round what can be pressed, with its names, for a first visitor to
 * the desk. Whoever starts before the end has understood. `access.css` times
 * it, from when the lines are there, and `Outlines` ends it.
 */
export const useFirstCue = (): void => {
  useEffect(() => {
    // A touched screen has `DeskTabs`, which say it for good
    if (wasSeen() || matchMedia("(hover: none)").matches) return;

    let isWanted = true;
    let pending = 0;
    let stopListening: (() => void) | null = null;
    const stop = () => {
      window.clearTimeout(pending);
      stopListening?.();
      stopListening = null;
      for (const doing of DOINGS) removeEventListener(doing, stop);
      if (useOutlines.getState().traced.length > 0) traceOutlines([]);
    };
    const start = () => {
      if (currentRoute().path !== "/") return;

      rememberSeen();
      traceOutlines(CUE);
    };

    void firstPicture.then(() => {
      if (!isWanted) return;

      stopListening = subscribeToRoute(stop);
      for (const doing of DOINGS) addEventListener(doing, stop);
      pending = window.setTimeout(start, WAIT_MILLISECONDS);
    });

    return () => {
      isWanted = false;
      stop();
    };
  }, []);
};
