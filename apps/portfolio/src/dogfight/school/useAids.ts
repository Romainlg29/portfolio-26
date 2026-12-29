import * as z from "zod/mini";
import { create } from "zustand";

const STORAGE_KEY = "dogfight-aids";

/** Who flies along in a lesson: the pilot's own best flight, or the instructor. */
export const GHOSTS = ["best", "instructor", "off"] as const;

export type GhostChoice = (typeof GHOSTS)[number];

/** Who the plane speaks as, as their recordings are called in `public/voices`. */
export const PLANE_VOICES = ["plane-9", "plane-8", "off"] as const;

export type PlaneVoice = (typeof PLANE_VOICES)[number];

/** Who teaches, and coaches in a fight against a bot. */
export const INSTRUCTOR_VOICES = [
  "instructor-1",
  "instructor-4",
  "off",
] as const;

export type InstructorVoice = (typeof INSTRUCTOR_VOICES)[number];

// Named so, as it is no promise's
const { catch: orElse } = z;

const saved = z.object({
  ghost: orElse(z.enum(GHOSTS), "best"),
  /** Whether a coach has a word to say in a fight against a bot */
  isCoached: orElse(z.boolean(), true),
  planeVoice: orElse(z.enum(PLANE_VOICES), "plane-9"),
  instructorVoice: orElse(z.enum(INSTRUCTOR_VOICES), "instructor-1"),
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

/** The one after another, and the first after the last. */
const after = <Choice>(choices: readonly Choice[], choice: Choice): Choice =>
  choices[(choices.indexOf(choice) + 1) % choices.length]!;

/** The next one after another: the pilot's best, the instructor, and nobody. */
export const nextGhost = (): void =>
  useAids.setState(({ ghost }) => ({ ghost: after(GHOSTS, ghost) }));

export const nextPlaneVoice = (): void =>
  useAids.setState(({ planeVoice }) => ({
    planeVoice: after(PLANE_VOICES, planeVoice),
  }));

export const nextInstructorVoice = (): void =>
  useAids.setState(({ instructorVoice }) => ({
    instructorVoice: after(INSTRUCTOR_VOICES, instructorVoice),
  }));

export const toggleCoach = (): void =>
  useAids.setState(({ isCoached }) => ({ isCoached: !isCoached }));
