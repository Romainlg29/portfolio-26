import { useEffect } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import type { FlightReplay } from "../../replay/FlightReplay";
import { showMoment, togglePlay } from "./editing";

const KEY_SECONDS: ReadonlyMap<string, number> = new Map([
  ["ArrowLeft", -0.1],
  ["ArrowRight", 0.1],
]);

const press = (
  event: KeyboardEvent,
  film: FlightReplay,
  clips: ClipStudio,
): void => {
  const { key, target } = event;

  if (key === "Escape") {
    event.preventDefault();
    clips.close();

    return;
  }
  // What is written in has these keys for itself
  if (target instanceof HTMLInputElement) {
    if (key === "Enter") target.blur();

    return;
  }

  const adds = KEY_SECONDS.get(key);

  if (adds !== undefined) showMoment(film, film.seconds + adds);
  // A button that has the focus is pressed by it
  if (key === " " && !(target instanceof HTMLButtonElement)) {
    event.preventDefault();
    togglePlay(film);
  }
};

/** The keys of the editor, wherever the focus is. */
export const useEditorKeys = (film: FlightReplay, clips: ClipStudio): void => {
  useEffect(() => {
    const listening = new AbortController();

    addEventListener("keydown", (event) => press(event, film, clips), {
      signal: listening.signal,
    });

    return () => listening.abort();
  }, [film, clips]);
};
