import { useEffect } from "react";
import type { FlightReplay } from "../replay/FlightReplay";

const SKIPS_SECONDS = 5;

/** What a key does, or null for one that is not the player's. */
const actOf = (film: FlightReplay, event: KeyboardEvent) => {
  const { key, target, repeat } = event;

  if (key === "Escape") return () => film.close();
  if (key === "ArrowLeft") return () => film.skip(-SKIPS_SECONDS);
  if (key === "ArrowRight") return () => film.skip(SKIPS_SECONDS);
  // A key of the page that has the focus is pressed by it
  if (key !== " " || target instanceof HTMLButtonElement) return null;

  return () => {
    if (!repeat) film.togglePlay();
  };
};

/**
 * The keys of a flight that is shown again. They come before the jet's, and
 * before those of the bar, which would go by less.
 */
export const useFilmKeys = (film: FlightReplay): void => {
  useEffect(() => {
    const listening = new AbortController();
    const press = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const act = actOf(film, event);

      if (!act) return;

      event.preventDefault();
      event.stopPropagation();
      act();
    };

    addEventListener("keydown", press, {
      signal: listening.signal,
      capture: true,
    });

    return () => listening.abort();
  }, [film]);
};
