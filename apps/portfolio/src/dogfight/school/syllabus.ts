import type { LessonId } from "@/deck/lessons";
import type { Rules } from "../flight/Rules";
import {
  type FlownLesson,
  readTerms,
  type TaughtLesson,
  teach,
} from "./flownLesson";
import { advanced } from "./lessons/advanced";
import { basics } from "./lessons/basics";
import { expert } from "./lessons/expert";
import { legend } from "./lessons/legend";

/**
 * What the page says of each lesson while it is flown. What is asked there, and how well
 * it goes, is up to the rules: `school` in `crates/combat` has the same goals and moves.
 * What the menu says is in `deck/lessons.ts`.
 */
export const syllabus: Readonly<Record<LessonId, TaughtLesson>> = {
  ...basics,
  ...advanced,
  ...expert,
  ...legend,
};

export const lessonOf = (rules: Rules, id: LessonId): FlownLesson =>
  teach(readTerms(rules.lesson(id)), syllabus[id]);
