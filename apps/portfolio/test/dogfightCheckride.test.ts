import { describe, expect, it, vi } from "vitest";
import { isOpen, useRecords } from "@/deck/useRecords";
import { chapters } from "@/deck/lessons";
import type { Combat } from "@/dogfight/combat/Combat";
import type { Rules } from "@/dogfight/flight/Rules";
import { School } from "@/dogfight/school/School";
import { type Flier, steerTo } from "@/dogfight/school/instructor/steering";
import { useSchool } from "@/dogfight/school/useSchool";
import { beginSchoolDays, flySchool } from "./flySchool";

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

  const listen = () => () => {};
  const combat = { onEvent: listen } as unknown as Combat;
  const rules = { groundHeight: () => 0 } as unknown as Rules;

  it.each([
    "first-checkride",
    "second-checkride",
    "third-checkride",
    "final-exam",
  ] as const)("brings stars for any win: %s", (lesson) => {
    const school = new School(combat, rules, vi.fn());
    const chimes: string[] = [];

    school.onChime((chime) => chimes.push(chime));
    school.begin(lesson);
    school.end({
      type: "ended",
      score: "won",
      ending: "crashed",
      rating: null,
    });

    expect(useSchool.getState().result?.stars).toBeGreaterThan(0);
    expect(chimes).toContain("pass");
    expect(school.run).toBeNull();
  });

  it("brings none to one who gives up or is lost", () => {
    const school = new School(combat, rules, vi.fn());

    for (const score of ["lost", "drawn"] as const) {
      school.begin("first-checkride");
      school.end({ type: "ended", score, ending: "shotDown", rating: null });
      expect(useSchool.getState().result?.isPassed).toBe(false);
    }
  });
});
