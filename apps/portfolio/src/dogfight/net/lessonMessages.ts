import * as z from "zod/mini";

export const vector = z.tuple([z.number(), z.number(), z.number()]);

/** In the order that the rules count them, as the drills are. */
export const SKILLS = ["rookie", "veteran", "ace", "ai"] as const;

export type Skill = (typeof SKILLS)[number];

/**
 * What there is to do on a range. The playground has the first three: nothing but flying,
 * or a target. The others are for the lessons, with somebody who comes head-on and turns,
 * is on the pilot's tail, launches from there, comes from far off, launches from there, or
 * fights by the gun alone.
 */
export const DRILLS = [
  "free",
  "drones",
  "bandit",
  "rival",
  "chaser",
  "heat",
  "far",
  "radar",
  "duel",
] as const;

export type Drill = (typeof DRILLS)[number];

/** How a lesson goes, or the challenge of a day, as `school.rs` in `crates/combat` judges it. */
export const lessonProgress = z.object({
  marks: z.array(
    z.object({
      grade: z.enum(["PERFECT", "GOOD", "DONE"]),
      points: z.number(),
      /** What a perfect one is worth, by how many came before it in a row */
      times: z.number(),
      seconds: z.number(),
    }),
  ),
  /** Its number in the goal that is on */
  move: z.number(),
  /** Of that move, from 0 to 1 */
  share: z.number(),
  /** Into the goal */
  seconds: z.number(),
  /** Null until it is passed */
  stars: z.nullable(z.number()),
  course: z.nullable(
    z.object({
      gates: z.array(z.object({ place: vector, way: vector })),
      radiusMeters: z.number(),
      passed: z.number(),
    }),
  ),
});

export type LessonProgress = z.infer<typeof lessonProgress>;
