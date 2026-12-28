import { useEffect } from "react";
import type { FlightReplay } from "../replay/FlightReplay";
import { SHOTS, useFlightReplay } from "../replay/useFlightReplay";

const SKIPS_SECONDS = 5;

/** As a drag of the mouse by so many pixels. */
const TURNS_PIXELS = 24;
const ZOOMS_TIMES = 1.15;

/** Alone, there is no other jet to go to. */
const followFoe = (film: FlightReplay): void => {
  if (useFlightReplay.getState().flight?.hasFoe === true) film.followNextJet();
};

const filmNext = (film: FlightReplay): void => {
  const shown = SHOTS.indexOf(useFlightReplay.getState().shot);

  film.film(SHOTS[(shown + 1) % SHOTS.length]!);
};

/** By where a key is, for W, A, S and D to be together on any keyboard. */
const CAMERA_KEYS: ReadonlyMap<string, (film: FlightReplay) => void> = new Map([
  ["KeyA", (film) => film.turn(TURNS_PIXELS, 0)],
  ["KeyD", (film) => film.turn(-TURNS_PIXELS, 0)],
  ["KeyW", (film) => film.turn(0, TURNS_PIXELS)],
  ["KeyS", (film) => film.turn(0, -TURNS_PIXELS)],
  ["KeyC", filmNext],
  ["Digit1", (film) => film.follow("own")],
  ["Numpad1", (film) => film.follow("own")],
  ["Digit3", (film) => film.followNextMissile()],
  ["Numpad3", (film) => film.followNextMissile()],
  ["Digit2", (film) => followFoe(film)],
  ["Numpad2", (film) => followFoe(film)],
  ["Equal", (film) => film.zoom(1 / ZOOMS_TIMES)],
  ["NumpadAdd", (film) => film.zoom(1 / ZOOMS_TIMES)],
  ["Minus", (film) => film.zoom(ZOOMS_TIMES)],
  ["NumpadSubtract", (film) => film.zoom(ZOOMS_TIMES)],
]);

/** What a key does, or null for one that is not the player's. */
const actOf = (film: FlightReplay, event: KeyboardEvent) => {
  const { key, target, repeat } = event;

  if (key === "Escape") return () => film.close();
  if (key === "ArrowLeft") return () => film.skip(-SKIPS_SECONDS);
  if (key === "ArrowRight") return () => film.skip(SKIPS_SECONDS);

  const move = CAMERA_KEYS.get(event.code);

  if (move) return () => move(film);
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
