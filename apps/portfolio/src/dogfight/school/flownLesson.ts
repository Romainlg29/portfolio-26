import { presets } from "@/jet/hardpoints";
import type { Drill, Loadout, Skill, Sky } from "../net/messages";
import type { FixedGates, GatePlan } from "./GateCourse";
import type { JudgeMaker, Test } from "./judges";
import type { Moment } from "./Moment";

/** One thing to do with the jet, told as an instructor in the back seat would. */
export type Move = {
  /** As short as a shout */
  cue: string;
  /** How it is done. `{pull}` becomes the key or the stick for it */
  how: string;
  /** What says that it is done, or the rings that it goes through */
  judge: JudgeMaker | GatePlan | FixedGates;
  /** What says that the figure is spoilt, and starts again from its first move */
  isSpoilt?: Test;
};

/** A few moves that count as one, against the clock. */
export type Goal = {
  title: string;
  /** Within this it is perfect */
  parSeconds: number;
  moves: readonly Move[];
};

/** What there is in the air: a target, or a bot that fights back. */
export type Setting =
  | { type: "playground"; drill: Drill }
  | { type: "train"; skill: Skill };

export type FlownLesson = {
  setting: Setting;
  sky?: Sky;
  loadout: Loadout;
  goals: readonly Goal[];
  /** Beside the points, what is worth an eye. `seconds` is since the lesson began */
  reading?: (moment: Moment, seconds: number) => string;
};

/** The challenge of a day, which is flown as a lesson is. */
export type DayId = `day-${number}`;
export type DayCourse = { day: number; lesson: FlownLesson };

export const dayIdOf = (day: number): DayId => `day-${day}`;

/** Nothing but the gun. */
export const CLEAN: Loadout = { assignment: {}, arePylonsFitted: false };
export const ARMED: Loadout = {
  assignment: presets.find(({ id }) => id === "air")!
    .assignment as Loadout["assignment"],
  arePylonsFitted: false,
};

/** Only what flies by heat, so that it is what the jet has chosen. */
export const HEAT: Loadout = {
  assignment: Object.fromEntries(
    Object.entries(ARMED.assignment).filter(
      ([, store]) => store === "aam_short_range",
    ),
  ),
  arePylonsFitted: false,
};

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
