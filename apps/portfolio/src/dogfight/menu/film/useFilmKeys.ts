import { useEffect } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import type { FlightReplay } from "../../replay/FlightReplay";
import { toggleOption } from "../../replay/useFilmOptions";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { FreeFlight } from "./FreeFlight";
import { keepPhoto } from "./keepPhoto";
import {
  changeSpeed,
  goToMoment,
  markSection,
  nextShot,
  toggleSection,
} from "./moments";
import {
  closeSheet,
  toggleBare,
  toggleSheet,
  useFilmPanel,
} from "./useFilmPanel";

const SKIPS_SECONDS = 5;

/** As a drag of the mouse by so many pixels. */
const TURNS_PIXELS = 24;
const ZOOMS_TIMES = 1.15;

type Act = (film: FlightReplay, clips: ClipStudio) => void;

/** By their place in the list. After the last jet come the missiles. */
const followAt = (film: FlightReplay, place: number): void => {
  const jets = useFlightReplay.getState().flight?.jets ?? [];
  const jet = jets[place - 1];

  if (jet) film.follow(jet.who);
  else if (place === jets.length + 1) film.followNextMissile();
};

const leave: Act = (film) => {
  const { sheet, isBare } = useFilmPanel.getState();

  if (sheet !== null) closeSheet();
  else if (isBare) toggleBare();
  else film.close();
};

/** By where a key is, for W, A, S and D to be together on any keyboard. */
const PLACED: ReadonlyMap<string, Act> = new Map<string, Act>([
  ["KeyA", (film) => film.turn(TURNS_PIXELS, 0)],
  ["KeyD", (film) => film.turn(-TURNS_PIXELS, 0)],
  ["KeyW", (film) => film.turn(0, TURNS_PIXELS)],
  ["KeyS", (film) => film.turn(0, -TURNS_PIXELS)],
  ["Digit0", (film) => film.film("auto")],
  ["Equal", (film) => film.zoom(1 / ZOOMS_TIMES)],
  ["NumpadAdd", (film) => film.zoom(1 / ZOOMS_TIMES)],
  ["Minus", (film) => film.zoom(ZOOMS_TIMES)],
  ["NumpadSubtract", (film) => film.zoom(ZOOMS_TIMES)],
]);

/** By what is written on them. */
const NAMED: ReadonlyMap<string, Act> = new Map<string, Act>([
  ["escape", leave],
  ["arrowup", (film) => changeSpeed(film, 1)],
  ["arrowdown", (film) => changeSpeed(film, -1)],
  [",", (film) => film.step(-1)],
  [".", (film) => film.step(1)],
  ["m", (film) => film.followNextMissile()],
  ["c", nextShot],
  ["i", (film) => markSection(film, "fromSeconds", film.seconds)],
  ["o", (film) => markSection(film, "untilSeconds", film.seconds)],
  ["l", toggleSection],
  ["n", () => toggleOption("hasNames")],
  ["g", () => toggleOption("hasMap")],
  ["t", () => toggleOption("hasPaths")],
  ["v", () => toggleSheet("view")],
  ["?", () => toggleSheet("keys")],
  ["h", toggleBare],
  [
    "p",
    (_film, clips) => {
      keepPhoto(clips).catch(() => {
        // The key for it says so when it is pressed
      });
    },
  ],
]);

const DIGIT = /^(?:Digit|Numpad)([1-9])$/;

const skipBy = (way: 1 | -1, isToMoment: boolean): Act =>
  isToMoment
    ? (film) => goToMoment(film, way)
    : (film) => film.skip(way * SKIPS_SECONDS);

/** What a key does, or null for one that is not the player's. */
const actOf = ({
  key,
  code,
  target,
  repeat,
  shiftKey,
}: KeyboardEvent): Act | null => {
  if (key === "ArrowLeft") return skipBy(-1, shiftKey);
  if (key === "ArrowRight") return skipBy(1, shiftKey);

  const place = DIGIT.exec(code)?.[1];

  if (place !== undefined) return (film) => followAt(film, Number(place));

  const act = PLACED.get(code) ?? NAMED.get(key.toLowerCase());

  if (act) return act;
  // A key of the page that has the focus is pressed by it
  if (key !== " " || target instanceof HTMLButtonElement) return null;

  return (film) => {
    if (!repeat) film.togglePlay();
  };
};

/**
 * The ends of the loop and the sheet's sliders go by the arrows themselves, and what the
 * sheet can switch by the space bar.
 */
const isOwnKey = ({ key, target }: KeyboardEvent): boolean => {
  if (!(target instanceof HTMLElement)) return false;

  return key === " "
    ? target.closest(".film-sheet") !== null
    : key.startsWith("Arrow") &&
        target.closest(".film-section, .film-sheet") !== null;
};

/**
 * The keys of a flight that is shown again. They come before the jet's, and
 * before those of the bar, which would go by less.
 */
export const useFilmKeys = (film: FlightReplay, clips: ClipStudio): void => {
  useEffect(() => {
    const listening = new AbortController();
    const { signal } = listening;
    const flight = new FreeFlight(film);
    const press = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isOwnKey(event)) return;

      const isTaken = flight.press(event);
      const act = isTaken ? null : actOf(event);

      if (!isTaken && !act) return;

      event.preventDefault();
      event.stopPropagation();
      act?.(film, clips);
    };

    addEventListener("keydown", press, { signal, capture: true });
    addEventListener("keyup", (event) => flight.letGo(event), { signal });
    addEventListener("blur", () => flight.stop(), { signal });

    return () => {
      listening.abort();
      flight.stop();
    };
  }, [film, clips]);
};
