import { useCallback, useRef } from "react";
import { isCalm } from "@/scene/isCalm";
import type { ViewName } from "./stations";

const FADE_MILLISECONDS = 260;

/**
 * Lets the picture back once it is the new one: the first frame of a place can
 * be long, and is drawn in the dark.
 */
const liftDark = (): void => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      delete document.documentElement.dataset.cut;
    }),
  );
};

/** Whether a straight flight between two views goes through the jet. */
export const isThroughJet = (from: ViewName | null, to: ViewName): boolean => {
  const ends = new Set([from, to]);

  return ends.has("cockpit") || (ends.has("jet-rear") && ends.has("jet-bay"));
};

/**
 * Takes the camera to a station: straight away when it can fly there, or in
 * the dark when a flight would go through the jet or is not wanted.
 */
export const useCut = () => {
  const last = useRef<ViewName | null>(null);
  const pending = useRef(0);

  return useCallback((view: ViewName, move: (isCut: boolean) => void) => {
    const from = last.current;
    const isSame = from === null || from === view;

    last.current = view;
    window.clearTimeout(pending.current);
    delete document.documentElement.dataset.cut;

    if (isSame || !(isThroughJet(from, view) || isCalm())) {
      move(from === null);

      return;
    }

    document.documentElement.dataset.cut = "";
    pending.current = window.setTimeout(() => {
      move(true);
      liftDark();
    }, FADE_MILLISECONDS);
  }, []);
};
