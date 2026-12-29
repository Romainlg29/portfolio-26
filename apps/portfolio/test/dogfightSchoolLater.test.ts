import { describe, it } from "vitest";
import { beginSchoolDays, expectToPass } from "./flySchool";
import { obey } from "./schoolPupils";

beginSchoolDays();

// The fights at the end of the chapters and against the ace are for people to win
describe("a lesson of the later chapters, flown by the real rules", () => {
  it.each([
    "break-turn",
    "yo-yos",
    "two-circle",
    "one-circle",
    "flares",
    "scissors",
    "over-the-shoulder",
    "notch",
    "long-shot",
    "cobra",
    "canyon",
  ] as const)("can be passed: %s", (lesson) => expectToPass(lesson, obey));
});
