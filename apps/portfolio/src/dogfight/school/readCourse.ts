import type { LessonId } from "@/deck/lessons";
import type { Rules } from "../flight/Rules";
import { lessonOfDay, readDaily } from "./daily";
import type { Flown } from "./LessonRun";
import { lessonOf } from "./syllabus";

/** What a wish is for, if it is a lesson or the challenge of a day. */
export const readCourse = (
  rules: Rules,
  lesson: LessonId | null,
  day: number | null,
): Flown | null => {
  if (lesson !== null) return { id: lesson, lesson: lessonOf(rules, lesson) };
  if (day === null) return null;

  return { id: day, lesson: lessonOfDay(readDaily(rules.daily(day))) };
};
