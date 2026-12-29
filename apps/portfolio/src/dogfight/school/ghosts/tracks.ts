import * as z from "zod/mini";
import type { LessonId } from "@/deck/lessons";
import type { DayId } from "../flownLesson";
import { once } from "@/scene/once";
import { readTrack, type Track, writeTrack } from "./Track";

const STORAGE_KEY = "dogfight-ghost-";

const written = z.record(
  z.string(),
  z.object({ seconds: z.number().check(z.positive()), track: z.string() }),
);

/** The tracks of a lesson, by the number of their goal. */
export type Tracks = ReadonlyMap<number, Track>;

export const readTracks = (kept: unknown): Tracks => {
  const tracks = new Map<number, Track>();
  const { data } = z.safeParse(written, kept);

  for (const [goal, { seconds, track }] of Object.entries(data ?? {})) {
    const read = readTrack(seconds, track);

    if (read) tracks.set(Number(goal), read);
  }

  return tracks;
};

export const writeTracks = (tracks: Tracks): z.infer<typeof written> =>
  Object.fromEntries(
    [...tracks].map(([goal, track]) => [
      goal,
      { seconds: track.seconds, track: writeTrack(track) },
    ]),
  );

/** How the visitor has flown each goal of a lesson at best. */
export const readBest = (lesson: LessonId | DayId): Tracks => {
  try {
    const kept = localStorage.getItem(`${STORAGE_KEY}${lesson}`);

    return readTracks(JSON.parse(kept ?? "{}"));
  } catch {
    // Spoilt, or a browser that keeps nothing
    return new Map();
  }
};

/** Those of other days, which nobody can fly again. */
const forgetOtherDays = (day: DayId): void => {
  const kept = Array.from({ length: localStorage.length }, (_key, index) =>
    localStorage.key(index),
  );

  for (const key of kept) {
    const isOtherDay =
      key?.startsWith(`${STORAGE_KEY}day-`) === true &&
      key !== `${STORAGE_KEY}${day}`;

    if (isOtherDay) localStorage.removeItem(key);
  }
};

const isDay = (id: LessonId | DayId): id is DayId => id.startsWith("day-");

export const keepBest = (lesson: LessonId | DayId, tracks: Tracks): void => {
  try {
    if (isDay(lesson)) forgetOtherDays(lesson);
    localStorage.setItem(
      `${STORAGE_KEY}${lesson}`,
      JSON.stringify(writeTracks(tracks)),
    );
  } catch {
    // Then only for as long as the lesson is flown
  }
};

/** How the instructor flies them: `test/instructorTracks.test.ts` writes it. */
export const loadInstructorTracks = once(
  async (): Promise<Readonly<Partial<Record<LessonId | DayId, Tracks>>>> => {
    const { default: lessons } = await import("./instructorTracks.json");

    return Object.fromEntries(
      Object.entries(lessons).map(([lesson, kept]) => [
        lesson,
        readTracks(kept),
      ]),
    );
  },
);
