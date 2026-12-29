import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { canBeShown, LESSON_IDS, type LessonId } from "@/deck/lessons";
import { isRace } from "@/dogfight/school/ghosts/Ghost";
import type { Track } from "@/dogfight/school/ghosts/Track";
import {
  readBest,
  readTracks,
  writeTracks,
} from "@/dogfight/school/ghosts/tracks";
import { instructors } from "@/dogfight/school/instructor/instructors";
import { lessonOf } from "@/dogfight/school/syllabus";
import { beginSchoolDays, createRules, flySchool, windOf } from "./flySchool";

const file = new URL(
  "../src/dogfight/school/ghosts/instructorTracks.json",
  import.meta.url,
);
/** In as many winds the instructor flies each lesson, and keeps the best of it. */
const FLIGHTS = 5;
const shown = LESSON_IDS.filter((id) => canBeShown(id));

const rules = createRules();

const racesOf = (lesson: LessonId): number[] =>
  [...lessonOf(rules, lesson).goals.keys()].filter((goal) =>
    isRace(lessonOf(rules, lesson), goal),
  );

const flyBest = (lesson: LessonId): ReadonlyMap<number, Track> => {
  for (let wind = 1; wind <= FLIGHTS; wind += 1) {
    vi.spyOn(Math, "random").mockImplementation(windOf(wind));
    flySchool(lesson, instructors[lesson]!);
  }

  return readBest(lesson);
};

beginSchoolDays();

// `pnpm ghosts` flies them anew, after a change to a lesson or to how a jet flies
describe.runIf(process.env.WRITE_GHOSTS)("the instructor", () => {
  it("flies all lessons as well as they can", { timeout: 600_000 }, () => {
    const flown = shown.map((lesson) => [lesson, writeTracks(flyBest(lesson))]);

    writeFileSync(file, `${JSON.stringify(Object.fromEntries(flown))}\n`);
    expect(flown).toHaveLength(shown.length);
  });
});

describe("the instructor's ghost", () => {
  const kept = JSON.parse(readFileSync(file, "utf8")) as Record<
    string,
    unknown
  >;

  it("can show what is no fight", () => {
    expect(Object.keys(instructors)).toEqual(shown);
  });

  it.each(shown)("is there for each race of a lesson: %s", (lesson) => {
    const tracks = readTracks(kept[lesson]);

    expect([...tracks.keys()]).toEqual(racesOf(lesson));
    for (const [goal, { seconds }] of tracks) {
      expect(seconds).toBeLessThan(
        lessonOf(rules, lesson).goals[goal]!.parSeconds * 1.5,
      );
    }
  });
});
