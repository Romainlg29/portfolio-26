import { describe, expect, it, vi } from "vitest";
import { isOpen, useRecords } from "@/deck/useRecords";
import { chapters } from "@/deck/lessons";
import type { Combat } from "@/dogfight/combat/Combat";
import { School } from "@/dogfight/school/School";
import { type Flier, steerTo } from "@/dogfight/school/instructor/steering";
import { useSchool } from "@/dogfight/school/useSchool";
import { lessonOf } from "@/dogfight/school/syllabus";
import { beginSchoolDays, createRules, flySchool } from "./flySchool";

beginSchoolDays();

/** Goes for the other jet, and lets a missile go whenever one can. */
const hunt: Flier = (cockpit) => {
  const { combat, demand, moment } = cockpit;

  demand.lever = 1;
  if (!moment.hasFoe) return;

  steerTo(cockpit, combat.toFoe, 6);
  if (moment.lock >= 1) combat.act("launch");
};

describe("a checkride", () => {
  it("is passed by a missile, and opens the next chapter", () => {
    const { ended, run } = flySchool("first-checkride", hunt);

    expect(ended).toMatchObject({ score: "won", ending: "shotDown" });
    expect(run.isPassed).toBe(true);
    expect(useSchool.getState().result).toMatchObject({
      lesson: "first-checkride",
      isPassed: true,
      isBest: true,
    });
    expect(useRecords.getState().records.get("first-checkride")).toBeDefined();
    expect(isOpen(chapters[1]!)).toBe(true);
  }, 20_000);
});

describe("a school's word on a checkride", () => {
  const listen = () => () => {};
  const combat = { onEvent: listen } as unknown as Combat;
  const rules = createRules();

  it.each([
    "first-checkride",
    "second-checkride",
    "third-checkride",
    "final-exam",
  ] as const)("is one goal, which brings what the rules say: %s", (id) => {
    const school = new School(combat, rules, vi.fn());
    const chimes: string[] = [];
    const mark = {
      grade: "GOOD",
      points: 800,
      times: 1,
      seconds: 200,
    } as const;

    school.onChime((chime) => chimes.push(chime));
    school.begin({ id, lesson: lessonOf(rules, id) });
    school.follow({
      marks: [mark],
      move: 0,
      share: 0,
      seconds: 0,
      stars: 2,
      course: null,
    });
    school.end();

    expect(useSchool.getState().result).toMatchObject({
      isPassed: true,
      points: 800,
      stars: 2,
    });
    expect(chimes).toEqual(["goal", "pass"]);
    expect(school.run).toBeNull();
  });

  it("brings none to one who gives up or is lost", () => {
    const school = new School(combat, rules, vi.fn());

    school.begin({
      id: "first-checkride",
      lesson: lessonOf(rules, "first-checkride"),
    });
    school.end();
    expect(useSchool.getState().result).toMatchObject({
      isPassed: false,
      stars: 0,
    });
  });
});
