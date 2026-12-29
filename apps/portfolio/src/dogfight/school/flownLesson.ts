import * as z from "zod/mini";
import { DRILLS, SKILLS, type Sky } from "../net/messages";
import type { InstructorLine } from "../voices/lines";
import type { Moment } from "./Moment";

/** One thing to do with the jet, told as an instructor in the back seat would. */
export type Move = {
  /** Its recording, which names no key. None outside the school */
  line?: InstructorLine;
  /** As short as a shout */
  cue: string;
  /** How it is done. `{pull}` becomes the key or the stick for it */
  how: string;
};

/** A few moves that count as one, against the clock. */
type TaughtGoal = { title: string; moves: readonly Move[] };

/** What the page says of a lesson. */
export type TaughtLesson = {
  goals: readonly TaughtGoal[];
  /** Beside the points, what is worth an eye. `seconds` is since the lesson began */
  reading?: (moment: Moment, seconds: number) => string;
};

/** What there is in the air: a target, or a bot that fights back. */
const setting = z.discriminatedUnion("type", [
  z.object({ type: z.literal("playground"), drill: z.enum(DRILLS) }),
  z.object({ type: z.literal("train"), skill: z.enum(SKILLS) }),
]);

const goalTerms = z.object({
  /** Within this it is perfect */
  parSeconds: z.number(),
  /** How many it has */
  moves: z.number(),
  /** Where its first ring is, if those stay where they are */
  firstPlace: z.nullable(z.tuple([z.number(), z.number(), z.number()])),
});

/** How a lesson is flown, as `school.rs` in `crates/combat` tells it. */
export const lessonTerms = z.object({
  setting,
  loadout: z.object({
    assignment: z.record(z.string(), z.string()),
    arePylonsFitted: z.boolean(),
  }),
  goals: z.array(goalTerms),
});

export type LessonTerms = z.infer<typeof lessonTerms>;
export type Goal = Omit<LessonTerms["goals"][number], "moves"> & TaughtGoal;

export type FlownLesson = Omit<LessonTerms, "goals"> & {
  sky?: Sky;
  goals: readonly Goal[];
  reading?: TaughtLesson["reading"];
};

export const readTerms = (told: unknown): LessonTerms =>
  z.parse(lessonTerms, told);

/** Puts what is said to how it is flown. Both have the same goals and moves. */
export const teach = (
  terms: LessonTerms,
  { goals, reading }: TaughtLesson,
): FlownLesson => ({
  ...terms,
  goals: terms.goals.map((goal, index) => {
    const taught = goals[index];

    if (taught?.moves.length !== goal.moves) {
      throw new Error(`The rules have other moves for goal ${index + 1}`);
    }

    return { ...goal, ...taught };
  }),
  reading,
});

/** The challenge of a day, which is flown as a lesson is. */
export type DayId = `day-${number}`;

export const dayIdOf = (day: number): DayId => `day-${day}`;

export const readLoad = ({ loadFactor, stamina }: Moment): string =>
  `${loadFactor.toFixed(1)} G   STAMINA ${Math.round(Math.max(stamina, 0) * 100)}%`;

export const readHeight = ({ position, speed }: Moment): string =>
  `${Math.round(speed * 1.943_84)} KT   ${Math.round(position.y * 3.280_84).toLocaleString("en")} FT`;

/** How far off the other jet is. */
export const readRange = ({ hasFoe, toFoe }: Moment): string =>
  hasFoe ? `${(toFoe.length() / 1852).toFixed(1)} NM TO THE FOE` : "NO CONTACT";

/** The nearest missile that comes, or else the other jet, and how far off it is. */
export const readThreat = (moment: Moment): string =>
  moment.missileMeters < Infinity
    ? `MISSILE ${(moment.missileMeters / 1852).toFixed(1)} NM`
    : readRange(moment);
