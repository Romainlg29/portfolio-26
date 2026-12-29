import * as z from "zod/mini";
import { create } from "zustand";

const STORAGE_KEY = "dogfight-aids";

/** Who flies along in a lesson: the pilot's own best flight, or the instructor. */
export const GHOSTS = ["best", "instructor", "off"] as const;

export type GhostChoice = (typeof GHOSTS)[number];

// Named so, as it is no promise's
const { catch: orElse } = z;

const saved = z.object({
  ghost: orElse(z.enum(GHOSTS), "best"),
  /** Whether a coach has a word to say in a fight against a bot */
  isCoached: orElse(z.boolean(), true),
});

/** What helps a pilot to learn, as they have set it. */
export type Aids = z.infer<typeof saved>;

const readSaved = (): Aids => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");

    return z.parse(saved, kept);
  } catch {
    // Spoilt, or a browser that keeps nothing
    return z.parse(saved, {});
  }
};

export const useAids = create<Aids>()(() => readSaved());

useAids.subscribe((aids) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(aids));
  } catch {
    // Then only for as long as the page is open
  }
});

/** Takes over what another page has written. */
export const rereadAids = (): void => useAids.setState(readSaved());

/** The next one after another: the pilot's best, the instructor, and nobody. */
export const nextGhost = (): void => {
  const at = GHOSTS.indexOf(useAids.getState().ghost);

  useAids.setState({ ghost: GHOSTS[(at + 1) % GHOSTS.length]! });
};

export const toggleCoach = (): void =>
  useAids.setState(({ isCoached }) => ({ isCoached: !isCoached }));
