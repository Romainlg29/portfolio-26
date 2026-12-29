import * as z from "zod/mini";
import { SKIES } from "../net/messages";
import {
  type FlownLesson,
  lessonTerms,
  type Move,
  readRange,
  type TaughtLesson,
  teach,
} from "./flownLesson";
import { formatSeconds } from "./formatSeconds";

const LEGS = ["First leg", "Second leg", "Last leg"] as const;

const place = z.tuple([z.number(), z.number(), z.number()]);

const daily = z.object({
  task: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("rings"),
      places: z.array(place),
      radiusMeters: z.number(),
      isLow: z.boolean(),
    }),
    z.object({ type: z.literal("drones"), count: z.number() }),
  ]),
  sky: z.enum(SKIES),
  parSeconds: z.number(),
  /** The same as a lesson: a few rings are a goal, or one drone */
  lesson: lessonTerms,
});

/** What is to be done on a day, as `daily.rs` in `crates/combat` draws it. */
export type Daily = z.infer<typeof daily>;

export const readDaily = (told: unknown): Daily => z.parse(daily, told);

const moveOf = (task: Daily["task"]): Move =>
  task.type === "rings"
    ? {
        line: task.isLow ? "Y01" : "Y02",
        cue: "THROUGH THE RINGS",
        how: task.isLow
          ? "They follow the ground. Go back for one that you miss."
          : "Look at the ring after the next. Go back for one that you miss.",
      }
    : {
        line: "Y03",
        cue: "SHOOT IT DOWN",
        how: "From behind, until it fills the sight: {gun}, in short bursts",
      };

/** The challenge of a day, to be flown as the lessons are. */
export const lessonOfDay = ({ task, sky, lesson }: Daily): FlownLesson => {
  const areRings = task.type === "rings";
  const moves = [moveOf(task)];
  const reading: TaughtLesson["reading"] = (moment, seconds) =>
    areRings
      ? `TIME ${formatSeconds(seconds)}`
      : `TIME ${formatSeconds(seconds)}   ${readRange(moment)}`;
  const goals = lesson.goals.map((_goal, index) => ({
    title: areRings
      ? (LEGS[index] ?? `Leg ${index + 1}`)
      : `Drone ${index + 1}`,
    moves,
  }));

  return { ...teach(lesson, { goals, reading }), sky };
};
