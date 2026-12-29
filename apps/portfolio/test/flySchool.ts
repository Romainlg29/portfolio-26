import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, vi } from "vitest";
import type { LessonId } from "@/deck/lessons";
import { useRecords } from "@/deck/useRecords";
import { useAids } from "@/dogfight/school/useAids";
import { useSchool } from "@/dogfight/school/useSchool";
import { Combat } from "@/dogfight/combat/Combat";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { Rules } from "@/dogfight/flight/Rules";
import { type InputDevice, PilotInput } from "@/dogfight/input/PilotInput";
import type { Ended } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import type { Rival } from "@/dogfight/school/ghosts/Ghost";
import { instructors } from "@/dogfight/school/instructor/instructors";
import type { Flier } from "@/dogfight/school/instructor/steering";
import type { LessonRun } from "@/dogfight/school/LessonRun";
import { School } from "@/dogfight/school/School";
import { syllabus } from "@/dogfight/school/syllabus";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
/** A wind that is the same on every run: the pupil is no better than it has to be. */
export const windOf = (seed: number): (() => number) => {
  let state = seed;

  return () => {
    state = (state * 16_807) % 2_147_483_647;

    return state / 2_147_483_647;
  };
};

const SEED = 7;
const FRAME_SECONDS = 1 / 30;

/** What became of a lesson that a pupil flew. */
export type Flown = {
  ended: Ended | null;
  seconds: number;
  run: LessonRun;
  /** When each goal was done */
  times: readonly number[];
};

/** What a frame of a lesson was like. */
export type SchoolDay = {
  rival: Rival | null;
  /** How far off the ghost was */
  meters: number;
  /** Whether the instructor flew */
  isShown: boolean;
};

type SchoolTerms = {
  mostSeconds?: number;
  onFrame?: (day: SchoolDay) => void;
  /** Whether the instructor flies it, for as long as the pupil lets them */
  isShown?: boolean;
};

/** Has a pupil fly a lesson by the real rules, from its start to its end. */
export const flySchool = (
  lesson: LessonId,
  pupil: Flier,
  { mostSeconds = 300, onFrame, isShown = false }: SchoolTerms = {},
): Flown => {
  const rules = new Rules(new WebAssembly.Instance(module));
  const { setting, loadout } = syllabus[lesson];
  const outcome: { ended: Ended | null } = { ended: null };
  const line = new TrainingLine(rules, {
    onMessage: (message) => {
      if (message.type === "matched") {
        combat.begin(message, loadout);
        useDogfight.setState({ stage: "fight", mode: "training" });
        school.begin(lesson, isShown);
      } else if (message.type === "view") combat.take(message);
      else if (message.type === "events") combat.tell(message.events);
      else if (message.type === "ended") outcome.ended = message;
    },
  });
  const hands: InputDevice = {
    read: (demand) => {
      if (school.run) {
        pupil({ combat, run: school.run, moment: school.moment, demand });
      }
    },
    release: () => {},
    dispose: () => {},
  };
  const combat = new Combat(rules, line, new PilotInput([hands]));
  const school: School = new School(combat, rules, () =>
    line.send({ type: "leave" }),
  );

  useDogfight.setState({ lastWish: { type: "lesson", lesson } });
  line.send({ ...setting, sky: "day", loadout });
  line.send({ type: "ready" });

  const run = school.run!;
  const times: number[] = [];
  let seconds = 0;

  while (outcome.ended === null && seconds < mostSeconds) {
    combat.advance(FRAME_SECONDS);
    school.advance(FRAME_SECONDS);
    seconds += FRAME_SECONDS;
    onFrame?.({
      rival: school.ghost.rival,
      meters: school.ghost.rival ? school.ghost.meters : 0,
      isShown: school.instructor.isFlying,
    });
    if (run.marks.length > times.length) times.push(seconds);
  }
  if (outcome.ended) school.end(outcome.ended);

  return { ended: outcome.ended, seconds, run, times };
};

/** What a browser keeps, for as long as a test. */
const createStorage = (): Pick<Storage, "getItem" | "setItem"> => {
  const kept = new Map<string, string>();

  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
  };
};

/** Has each test begin with the same wind, and without a star. */
export const beginSchoolDays = (): void => {
  beforeEach(() => {
    vi.spyOn(Math, "random").mockImplementation(windOf(SEED));
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("localStorage", createStorage());
    useRecords.setState({ records: new Map() });
    useAids.setState({ ghost: "best" });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    useDogfight.setState(useDogfight.getInitialState());
  });
};

/** Has the instructor fly a lesson, who passes it and is told so. */
export const expectToPass = (lesson: LessonId): void => {
  const { run, ended } = flySchool(lesson, instructors[lesson]!);

  expect(run.isPassed).toBe(true);
  expect(ended?.ending).toBe("forfeited");
  expect(useSchool.getState().result).toMatchObject({
    lesson,
    isPassed: true,
    isBest: true,
  });
  expect(useRecords.getState().records.get(lesson)?.stars).toBe(run.stars);
};
