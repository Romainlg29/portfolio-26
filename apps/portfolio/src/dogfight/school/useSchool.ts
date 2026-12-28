import { create } from "zustand";
import type { LessonId } from "@/deck/lessons";
import type { Rank } from "@/deck/useRecords";
import type { Mark } from "./LessonRun";

/** How a lesson went. */
export type LessonResult = {
  lesson: LessonId;
  isPassed: boolean;
  points: number;
  /** None for one that was not flown to its end */
  stars: number;
  marks: readonly Mark[];
  /** Whether it never went better */
  isBest: boolean;
  /** What the pilot is called since then, or null if that is as before */
  promotion: Rank | null;
};

/** What the menu tells of the last lesson. The one that is flown is `School`'s. */
export const useSchool = create<{ result: LessonResult | null }>()(() => ({
  result: null,
}));
