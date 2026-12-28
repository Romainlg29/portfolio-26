import { useEffect } from "react";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { useFilmPanel } from "./useFilmPanel";

const IDLE_AFTER_MILLISECONDS = 3500;

/** While it waits, or with a sheet open, somebody is about to press something. */
const isWanted = (): boolean =>
  !useFlightReplay.getState().isPlaying ||
  useFilmPanel.getState().sheet !== null;

/** Has the controls go once nobody moves, and come back as somebody does. */
export const useIdle = (): void => {
  useEffect(() => {
    const listening = new AbortController();
    const { signal } = listening;
    let timer = 0;
    const wait = (): void => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (isWanted()) wait();
        else useFilmPanel.setState({ isIdle: true });
      }, IDLE_AFTER_MILLISECONDS);
    };
    const wake = (): void => {
      if (useFilmPanel.getState().isIdle) {
        useFilmPanel.setState({ isIdle: false });
      }
      wait();
    };

    // It has come to its end, or waits: there is something to choose again
    const stopWatching = useFlightReplay.subscribe(
      ({ isPlaying }, { isPlaying: wasPlaying }) => {
        if (wasPlaying && !isPlaying) wake();
      },
    );

    wait();
    addEventListener("keydown", wake, { signal, capture: true });
    addEventListener("focusin", wake, { signal });
    addEventListener(
      "pointermove",
      // A finger turns the camera without anything in its way
      ({ pointerType }) => (pointerType === "touch" ? wait() : wake()),
      { signal },
    );
    addEventListener("pointerdown", wait, { signal });

    return () => {
      listening.abort();
      stopWatching();
      clearTimeout(timer);
    };
  }, []);
};
