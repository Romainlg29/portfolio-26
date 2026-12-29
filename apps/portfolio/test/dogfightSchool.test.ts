import { describe, expect, it } from "vitest";
import { LESSON_IDS } from "@/deck/lessons";
import { rankAt } from "@/deck/useRecords";
import { mostPoints, pointsOf, starsFor } from "@/dogfight/school/scoring";
import { beginSchoolDays, expectToPass, flySchool } from "./flySchool";
import { flyFigures, flyGates, level, shoot, turnHard } from "./schoolPupils";

beginSchoolDays();

describe("a lesson of the basics, flown by the real rules", () => {
  it.each([
    ["gates", flyGates],
    ["hard-turn", turnHard],
    ["over-the-top", flyFigures],
    ["gun-pass", shoot],
  ] as const)("can be passed: %s", (lesson, pupil) =>
    expectToPass(lesson, pupil),
  );
});

describe("any lesson", () => {
  it.each(LESSON_IDS)("is not passed by flying straight on: %s", (lesson) => {
    expect(flySchool(lesson, level, 40).run.isPassed).toBe(false);
  });
});

describe("the points of a lesson", () => {
  it("are fewer the later, and never none", () => {
    expect(pointsOf(5, 10, 1)).toBe(1000);
    expect(pointsOf(20, 10, 0)).toBeLessThan(1000);
    expect(pointsOf(500, 10, 0)).toBe(300);
  });

  it("grow with each perfect goal after another, up to twice as many", () => {
    expect([1, 2, 3, 9].map((streak) => pointsOf(1, 10, streak))).toEqual([
      1000, 1250, 1500, 2000,
    ]);
  });

  it("bring three stars for all of them, and one for any end", () => {
    expect(starsFor(mostPoints(4), 4)).toBe(3);
    expect(starsFor(mostPoints(4) * 0.6, 4)).toBe(2);
    expect(starsFor(1200, 4)).toBe(1);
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
