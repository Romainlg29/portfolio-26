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

/** The best that was flown in a lesson. */
export const record = z.object({
  points: z.number().check(z.nonnegative()),
  stars: z.number().check(z.minimum(1), z.maximum(MOST_STARS)),
});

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

/**
 * What the visitor has passed in the dogfight's school. With a combat server it is that
 * one's word, of which the browser keeps a copy.
 */
export const useRecords = create<{ records: Records }>()(() => ({
  records: readSaved(),
}));

/** Takes in what the same pilot has flown on another page. */
export const followRecords = (key: string | null): void => {
  if (key === STORAGE_KEY) useRecords.setState({ records: readSaved() });
};

/** Keeps these and no others. */
export const takeRecords = (records: Records): void => {
  useRecords.setState({ records });
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries(records)),
    );
  } catch {
    // Then only for as long as the page is open
  }
};

/**
 * Keeps how a lesson was flown, if it never went better.
 * @returns Whether it is the best so far
 */
export const keepRecord = (id: LessonId, flown: LessonRecord): boolean => {
  const { records } = useRecords.getState();
  const before = records.get(id);

  if (before && before.points >= flown.points) return false;

  takeRecords(new Map(records).set(id, flown));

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
  { id: "legend", stars: 52 },
  { id: "ace", stars: 36 },
  { id: "flightLead", stars: 20 },
  { id: "wingman", stars: 8 },
  { id: "cadet", stars: 0 },
] as const;

export const RANK_IDS = [
  "cadet",
  "wingman",
  "flightLead",
  "ace",
  "legend",
] as const;

export type RankId = (typeof RANK_IDS)[number];

export const RANK_NAMES: Readonly<Record<RankId, string>> = {
  cadet: "Cadet",
  wingman: "Wingman",
  flightLead: "Flight lead",
  ace: "Ace",
  legend: "Legend",
};

/** From how many stars on a pilot has a rank. */
export const starsFor = (rank: RankId): number =>
  RANKS.find(({ id }) => id === rank)!.stars;

export type Rank = {
  id: RankId;
  name: string;
  stars: number;
  /** The next one, and how many stars it still takes, or null at the top */
  next: { name: string; missing: number } | null;
};

export const rankAt = (stars: number): Rank => {
  const place = RANKS.findIndex((rank) => stars >= rank.stars);
  const next = RANKS[place - 1];

  return {
    id: RANKS[place]!.id,
    name: RANK_NAMES[RANKS[place]!.id],
    stars,
    next: next
      ? { name: RANK_NAMES[next.id], missing: next.stars - stars }
      : null,
  };
};

export const readRank = (): Rank => rankAt(sumOf(LESSON_IDS));
