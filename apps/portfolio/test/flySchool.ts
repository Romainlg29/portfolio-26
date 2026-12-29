import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { Quaternion, Vector3 } from "three";
import type { LessonId } from "@/deck/lessons";
import { useRecords } from "@/deck/useRecords";
import { useSchool } from "@/dogfight/school/useSchool";
import { Combat } from "@/dogfight/combat/Combat";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { Rules } from "@/dogfight/flight/Rules";
import {
  type Demand,
  type InputDevice,
  PilotInput,
} from "@/dogfight/input/PilotInput";
import type { Ended } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import type { LessonRun } from "@/dogfight/school/LessonRun";
import type { Moment } from "@/dogfight/school/Moment";
import { School } from "@/dogfight/school/School";
import { syllabus } from "@/dogfight/school/syllabus";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
/** The same wind on every run: the pupil is no better than it has to be. */
const drawAlike = (): (() => number) => {
  let state = 7;

  return () => {
    state = (state * 16_807) % 2_147_483_647;

    return state / 2_147_483_647;
  };
};

const FRAME_SECONDS = 1 / 30;

/** Everything a pupil can see and do. */
export type Cockpit = {
  combat: Combat;
  run: LessonRun;
  moment: Moment;
  demand: Demand;
};

/** Flies by one move of a lesson: the pupil reads the cue, as a visitor does. */
export type Pupil = (cockpit: Cockpit) => void;

const inverse = new Quaternion();
const local = new Vector3();
const clamp = (value: number): number => Math.min(Math.max(value, -1), 1);

/** Rolls until what is wanted is over the canopy, and pulls towards it. */
export const steerTo = (
  { combat, demand }: Cockpit,
  towards: Vector3,
  gain = 4,
): void => {
  local
    .copy(towards)
    .normalize()
    .applyQuaternion(inverse.copy(combat.own.attitude).invert());

  const aside = Math.atan2(local.x, local.y);
  const off = Math.acos(clamp(-local.z));

  if (off < 0.03) {
    demand.roll += clamp(local.x * 6);
    demand.pitch += clamp(local.y * gain * 2);

    return;
  }

  demand.roll += clamp(aside * 1.6 - combat.own.rates.y * 0.2);
  if (Math.abs(aside) < 0.6) demand.pitch += clamp(off * gain);
};

/** Turns the lift to a bank, in radians to the right. */
export const bankTo = ({ combat, demand }: Cockpit, bank: number): void => {
  const up = new Vector3(0, 1, 0).applyQuaternion(combat.own.attitude);
  const right = new Vector3(1, 0, 0).applyQuaternion(combat.own.attitude);
  const now = Math.atan2(-right.y, up.y);
  const off = Math.atan2(Math.sin(bank - now), Math.cos(bank - now));

  demand.roll += clamp(off * 1.6);
};

/** What became of a lesson that a pupil flew. */
export type Flown = {
  ended: Ended | null;
  seconds: number;
  run: LessonRun;
  /** When each goal was done */
  times: readonly number[];
};

/** Has a pupil fly a lesson by the real rules, from its start to its end. */
export const flySchool = (
  lesson: LessonId,
  pupil: Pupil,
  mostSeconds: number,
): Flown => {
  const rules = new Rules(new WebAssembly.Instance(module));
  const { setting, loadout } = syllabus[lesson];
  const outcome: { ended: Ended | null } = { ended: null };
  const line = new TrainingLine(rules, {
    onMessage: (message) => {
      if (message.type === "matched") {
        combat.begin(message, loadout);
        useDogfight.setState({ stage: "fight", mode: "training" });
        school.begin(lesson);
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
    if (run.marks.length > times.length) times.push(seconds);
  }
  if (outcome.ended) school.end(outcome.ended);

  return { ended: outcome.ended, seconds, run, times };
};

/** Has each test begin with the same wind, and without a star. */
export const beginSchoolDays = (): void => {
  beforeEach(() => {
    vi.spyOn(Math, "random").mockImplementation(drawAlike());
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    useRecords.setState({ records: new Map() });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    useDogfight.setState(useDogfight.getInitialState());
  });
};

/** Has a pupil fly a lesson, who passes it and is told so. */
export const expectToPass = (lesson: LessonId, pupil: Pupil): void => {
  const { run, ended } = flySchool(lesson, pupil, 300);

  expect(run.isPassed).toBe(true);
  expect(ended?.ending).toBe("forfeited");
  expect(useSchool.getState().result).toMatchObject({
    lesson,
    isPassed: true,
    isBest: true,
  });
  expect(useRecords.getState().records.get(lesson)?.stars).toBe(run.stars);
};
