import { create } from "zustand";
import type { LessonId } from "@/deck/lessons";
import type { Rank } from "@/deck/useRecords";
import type { DailyStanding } from "../net/dailyServer";
import type { Mark } from "./LessonRun";

/** How a lesson went. */
export type LessonResult = {
  lesson: LessonId;
  isPassed: boolean;
  /** Whether the instructor has flown some of it */
  isAssisted: boolean;
  points: number;
  /** None for one that was not flown to its end, or not alone */
  stars: number;
  marks: readonly Mark[];
  /** Whether it never went better */
  isBest: boolean;
  /** What the pilot is called since then, or null if that is as before */
  promotion: Rank | null;
  /**
   * What the server made of it. Null where nobody is asked, as for one without stars, and
   * `later` while it cannot be asked, and `uncounted` for one that was not begun with it.
   */
  server: "asking" | "kept" | "refused" | "later" | "uncounted" | null;
};

/** How the challenge of a day went. */
export type DayResult = {
  day: number;
  isPassed: boolean;
  /** For all of it */
  seconds: number;
  /** Whether it never went better on that day */
  isBest: boolean;
  /**
   * Where the pilot is among all who flew it, once the server has said so. Null where
   * nobody is asked, or it was not passed.
   */
  standing: DailyStanding | "asking" | "failed" | "uncounted" | null;
};

type Results = { result: LessonResult | null; day: DayResult | null };

/** What the menu tells of the last lesson. The one that is flown is `School`'s. */
export const useSchool = create<Results>()(() => ({
  result: null,
  day: null,
}));
