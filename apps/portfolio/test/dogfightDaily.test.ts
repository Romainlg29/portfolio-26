import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { bestOf, keepDaily, streakOn, useDaily } from "@/deck/useDaily";
import { readDayDebrief } from "@/dogfight/board/pages/daily";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { formatSeconds } from "@/dogfight/school/formatSeconds";
import { keepBest, readBest } from "@/dogfight/school/ghosts/tracks";
import { instructors } from "@/dogfight/school/instructor/instructors";
import { type Flier, steerTo } from "@/dogfight/school/instructor/steering";
import { type DayResult, useSchool } from "@/dogfight/school/useSchool";
import { beginSchoolDays, flySchool, type SchoolDay } from "./flySchool";

/** One with drones, a high course, and a low one. */
const DRONES = 20_450;
const HIGH = 20_451;
const LOW = 20_452;
const LEVEL = new Vector3(0, 0.05, -1);

/** Slow enough for the turns, as whoever flies a course learns. */
const fly: Flier = (cockpit) => {
  const { combat, run, demand } = cockpit;
  const gate = run.course?.next;
  const { position, velocity } = combat.own;

  if (!run.course && !run.isPassed) {
    instructors["gun-pass"]!(cockpit);

    return;
  }

  demand.lever = velocity.length() > 200 ? -0.5 : 1;
  steerTo(cockpit, gate ? gate.place.clone().sub(position) : LEVEL);
};

beginSchoolDays();

describe("the challenge of a day", () => {
  it.each([
    ["the rings of a high course", HIGH],
    ["the rings of a low course", LOW],
    ["drones", DRONES],
  ] as const)("is done with %s", (_name, day) => {
    const { run } = flySchool(day, fly);
    const { day: result } = useSchool.getState();
    expect(run.isPassed).toBe(true);
    expect(result).toMatchObject({ day, isPassed: true, isBest: true });
    expect(result!.seconds).toBeCloseTo(run.allSeconds);
    expect(useSchool.getState().result).toBeNull();
    expect(bestOf(day)).toBeCloseTo(run.allSeconds);
  });

  it("is raced against one's best, leg by leg, through the same rings", () => {
    flySchool(HIGH, fly);

    const seen: SchoolDay[] = [];

    flySchool(HIGH, fly, { onFrame: (day) => seen.push(day) });

    const apart = seen
      .filter(({ rival }) => rival === "best")
      .map(({ meters }) => meters);

    expect(readBest(`day-${HIGH}`).size).toBe(3);
    expect(apart.length).toBeGreaterThan(1000);
    expect(Math.max(...apart)).toBeLessThan(300);
  }, 20_000);

  it("leaves no ghosts of days that are over, and all of the lessons", () => {
    const old = `dogfight-ghost-day-${HIGH}`;

    localStorage.setItem(old, "{}");
    localStorage.setItem("dogfight-ghost-gates", "{}");
    keepBest(`day-${LOW}`, new Map());

    expect(localStorage.getItem(old)).toBeNull();
    expect(localStorage.getItem("dogfight-ghost-gates")).toBe("{}");
    expect(localStorage.getItem(`dogfight-ghost-day-${LOW}`)).toBe("{}");
  });

  it("counts for nothing when it is given up", () => {
    flySchool(HIGH, () => {}, { mostSeconds: 20 });
    expect(useDaily.getState().last).toBeNull();
  });
});

describe("what the menu says of it", () => {
  it("tells the time, the streak, and who was faster", () => {
    const { run } = flySchool(DRONES, fly);
    const read = (standing: DayResult["standing"]) => {
      const { day } = useSchool.getState();

      useSchool.setState({ day: { ...day!, standing } });

      return readDayDebrief({} as Dogfight, []);
    };
    const mine = { callsign: "Cobalt Tempest 35", seconds: 50 };

    expect(read(null)?.hero).toEqual({
      picture: "won",
      text: formatSeconds(run.allSeconds),
      isBad: false,
    });
    expect(read(null)?.lines).toEqual([
      "Your best of the day. 1 day in a row.",
    ]);
    expect(read({ ...mine, place: 1 })?.lines?.[1]).toContain("Nobody");
    expect(read({ ...mine, place: 4 })?.lines?.[1]).toContain("number 4");

    useDogfight.setState({ lastWish: { type: "train", skill: "ace" } });
    expect(read(null)).toBeNull();
  });
});

describe("a streak", () => {
  it("grows by one each day, and is lost after a day without", () => {
    expect(streakOn(100)).toBe(0);
    expect(keepDaily(100, 60)).toBe(true);
    expect(keepDaily(100, 70)).toBe(false);
    expect(keepDaily(100, 50)).toBe(true);
    expect([streakOn(100), bestOf(100)]).toEqual([1, 50]);

    expect(keepDaily(101, 90)).toBe(true);
    expect([streakOn(101), streakOn(102), streakOn(103)]).toEqual([2, 2, 0]);
    expect(bestOf(102)).toBeNull();
    // Yesterday's, begun before midnight
    expect(keepDaily(100, 10)).toBe(false);

    keepDaily(110, 60);
    expect(streakOn(110)).toBe(1);
  });
});

describe("a time", () => {
  it("has minutes, seconds and tenths", () => {
    expect([4.04, 59.97, 64.2, 600].map((time) => formatSeconds(time))).toEqual(
      ["0:04.0", "1:00.0", "1:04.2", "10:00.0"],
    );
  });
});
