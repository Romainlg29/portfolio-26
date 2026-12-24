import { useCallback, useRef } from "react";
import type { StationName } from "@/router";

const FADE_MILLISECONDS = 260;

const isCalm = (): boolean =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Takes the camera to a station: straight away when it can fly there, or in
 * the dark when a flight would go through the canopy or is not wanted.
 */
export const useCut = () => {
  const last = useRef<StationName | null>(null);
  const pending = useRef(0);

  return useCallback((station: StationName, move: (isCut: boolean) => void) => {
    const from = last.current;
    const isSame = from === null || from === station;
    const isThroughGlass = from === "cockpit" || station === "cockpit";

    last.current = station;
    window.clearTimeout(pending.current);
    delete document.documentElement.dataset.cut;

    if (isSame || !(isThroughGlass || isCalm())) {
      move(from === null);

      return;
    }

    document.documentElement.dataset.cut = "";
    pending.current = window.setTimeout(() => {
      move(true);
      delete document.documentElement.dataset.cut;
    }, FADE_MILLISECONDS);
  }, []);
};
