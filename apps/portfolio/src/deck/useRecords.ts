import * as z from "zod/mini";
import { create } from "zustand";
import {
  type Chapter,
  chapters,
  isLesson,
  LESSON_IDS,
  type LessonId,
  MOST_STARS,
} from "./lessons";

const STORAGE_KEY = "dogfight-school";

const record = z.object({
  points: z.number().check(z.nonnegative()),
  stars: z.number().check(z.minimum(1), z.maximum(MOST_STARS)),
});

/** The best that was flown in a lesson. */
export type LessonRecord = z.infer<typeof record>;

type Records = ReadonlyMap<LessonId, LessonRecord>;

const readSaved = (): Records => {
  const saved = new Map<LessonId, LessonRecord>();

  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");

    for (const [id, value] of Object.entries(kept ?? {})) {
      const read = z.safeParse(record, value);

      // One of a lesson that is no more, or spoilt, is left out
      if (isLesson(id) && read.success) saved.set(id, read.data);
    }
  } catch {
    // Spoilt, or a browser that keeps nothing
  }

  return saved;
};

/** What the visitor has passed in the dogfight's school. It stays in their browser. */
export const useRecords = create<{ records: Records }>()(() => ({
  records: readSaved(),
}));

/**
 * Keeps how a lesson was flown, if it never went better.
 * @returns Whether it is the best so far
 */
export const keepRecord = (id: LessonId, flown: LessonRecord): boolean => {
  const { records } = useRecords.getState();
  const before = records.get(id);

  if (before && before.points >= flown.points) return false;

  const after = new Map(records).set(id, {
    points: flown.points,
    stars: Math.max(flown.stars, before?.stars ?? 0),
  });

  useRecords.setState({ records: after });
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries(after)),
    );
  } catch {
    // Then only for as long as the page is open
  }

  return true;
};

export const starsOf = (id: LessonId): number =>
  useRecords.getState().records.get(id)?.stars ?? 0;

const sumOf = (ids: readonly LessonId[]): number =>
  ids.reduce((sum, id) => sum + starsOf(id), 0);

export const starsIn = ({ lessons }: Chapter): number =>
  sumOf(lessons.map(({ id }) => id));

/** Whoever passed the checkride of the chapter before may fly this one. */
export const isOpen = (chapter: Chapter): boolean => {
  const before = chapters[chapters.indexOf(chapter) - 1];

  return before === undefined || starsOf(before.lessons.at(-1)!.id) > 0;
};

/** The first lesson that is open and not passed yet, or null once all are. */
export const nextLesson = (): LessonId | null =>
  chapters
    .filter((chapter) => isOpen(chapter))
    .flatMap(({ lessons }) => lessons.map(({ id }) => id))
    .find((id) => starsOf(id) === 0) ?? null;

/** What a pilot is called, from so many stars on. */
const RANKS = [
  { name: "Legend", stars: 52 },
  { name: "Ace", stars: 36 },
  { name: "Flight lead", stars: 20 },
  { name: "Wingman", stars: 8 },
  { name: "Cadet", stars: 0 },
] as const;

export type Rank = {
  name: string;
  stars: number;
  /** The next one, and how many stars it still takes, or null at the top */
  next: { name: string; missing: number } | null;
};

export const rankAt = (stars: number): Rank => {
  const place = RANKS.findIndex((rank) => stars >= rank.stars);
  const next = RANKS[place - 1];

  return {
    name: RANKS[place]!.name,
    stars,
    next: next ? { name: next.name, missing: next.stars - stars } : null,
  };
};

export const readRank = (): Rank => rankAt(sumOf(LESSON_IDS));
