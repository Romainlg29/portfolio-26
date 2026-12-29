import type { LessonId } from "@/deck/lessons";
import type { FlownLesson } from "./flownLesson";
import { advanced } from "./lessons/advanced";
import { basics } from "./lessons/basics";
import { expert } from "./lessons/expert";
import { legend } from "./lessons/legend";

/** How each lesson is flown. What the menu says of it is in `deck/lessons.ts`. */
export const syllabus: Readonly<Record<LessonId, FlownLesson>> = {
  ...basics,
  ...advanced,
  ...expert,
  ...legend,
};
