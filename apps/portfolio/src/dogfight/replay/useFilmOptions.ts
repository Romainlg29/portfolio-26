import * as z from "zod/mini";
import { create } from "zustand";

const STORAGE_KEY = "dogfight-replay-shown";

/** What the graph over the bar is of. */
export const GRAPHS = ["height", "speed", "load", "distance"] as const;

export type Graph = (typeof GRAPHS)[number];

// Named so, as it is no promise's
const { catch: orElse } = z;

const saved = z.object({
  /** What is written on the jets in the picture */
  hasNames: orElse(z.boolean(), true),
  /** Speed, height and load of whom is followed */
  hasNumbers: orElse(z.boolean(), true),
  hasMap: orElse(z.boolean(), false),
  hasGraph: orElse(z.boolean(), false),
  /** Where jets and missiles came from, as ribbons in the air */
  hasPaths: orElse(z.boolean(), false),
  isSlowAtLosses: orElse(z.boolean(), true),
  graph: orElse(z.enum(GRAPHS), "height"),
});

export type FilmOptions = z.infer<typeof saved>;
export type FilmSwitch = Exclude<keyof FilmOptions, "graph">;

const readSaved = (): FilmOptions => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");

    return z.parse(saved, kept);
  } catch {
    // Spoilt, or a browser that keeps nothing
    return z.parse(saved, {});
  }
};

/** How the visitor likes replays: it is the same for the next one. */
export const useFilmOptions = create<FilmOptions>()(readSaved);

const choose = (chosen: Partial<FilmOptions>): void => {
  useFilmOptions.setState(chosen);
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(useFilmOptions.getState()),
    );
  } catch {
    // Then only for as long as the page is open
  }
};

export const toggleOption = (option: FilmSwitch): void =>
  choose({ [option]: !useFilmOptions.getState()[option] });

export const showNextGraph = (): void => {
  const shown = GRAPHS.indexOf(useFilmOptions.getState().graph);

  choose({ graph: GRAPHS[(shown + 1) % GRAPHS.length]! });
};
