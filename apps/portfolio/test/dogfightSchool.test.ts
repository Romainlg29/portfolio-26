import { describe, expect, it } from "vitest";
import { LESSON_IDS } from "@/deck/lessons";
import { rankAt } from "@/deck/useRecords";
import { beginSchoolDays, expectToPass, flySchool } from "./flySchool";
import { level } from "@/dogfight/school/instructor/instructors";

beginSchoolDays();

describe("a lesson of the basics, flown by the real rules", () => {
  it.each(["gates", "hard-turn", "over-the-top", "gun-pass"] as const)(
    "can be passed: %s",
    (lesson) => expectToPass(lesson),
  );
});

describe("any lesson", () => {
  it.each(LESSON_IDS)("is not passed by flying straight on: %s", (lesson) => {
    expect(flySchool(lesson, level, { mostSeconds: 40 }).run.isPassed).toBe(
      false,
    );
  });
});

describe("a pilot's rank", () => {
  it("goes by the stars, and says how far the next one is", () => {
    expect(rankAt(0)).toMatchObject({ name: "Cadet" });
    expect(rankAt(9)).toMatchObject({
      name: "Wingman",
      next: { name: "Flight lead", missing: 11 },
    });
    expect(rankAt(60).next).toBeNull();
  });
});
