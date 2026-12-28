import { MOST_STARS } from "@/deck/lessons";

/** How well one goal was flown. */
export const GRADES = ["PERFECT", "GOOD", "DONE"] as const;

export type Grade = (typeof GRADES)[number];

const MOST_POINTS = 1000;
const LEAST_POINTS = 300;
/** Each perfect goal after another is worth so much more. */
const STREAK_STEP = 0.25;
const MOST_TIMES = 2;
/** Of all there is to get, for the third star and the second. */
const STAR_SHARES = [0.85, 0.5] as const;

export const gradeOf = (seconds: number, parSeconds: number): Grade => {
  if (seconds <= parSeconds) return "PERFECT";

  return seconds <= parSeconds * 2 ? "GOOD" : "DONE";
};

/** How many times its points a perfect goal is worth, as the first of a streak or a later one. */
export const timesOf = (streak: number): number =>
  Math.min(1 + Math.max(streak - 1, 0) * STREAK_STEP, MOST_TIMES);

/** @param streak How many perfect goals in a row, this one among them */
export const pointsOf = (
  seconds: number,
  parSeconds: number,
  streak: number,
): number => {
  const late = Math.min(
    Math.max((seconds - parSeconds) / (parSeconds * 2), 0),
    1,
  );
  const points = MOST_POINTS - (MOST_POINTS - LEAST_POINTS) * late;

  return Math.round((points * timesOf(streak)) / 10) * 10;
};

/** All the points of a lesson with so many goals, flown without a flaw. */
export const mostPoints = (goals: number): number =>
  Array.from({ length: goals }, (_goal, index) =>
    pointsOf(0, 1, index + 1),
  ).reduce((sum, points) => sum + points, 0);

export const starsFor = (points: number, goals: number): number => {
  const share = points / mostPoints(goals);
  const missing = STAR_SHARES.findIndex((least) => share >= least);

  return missing === -1 ? 1 : MOST_STARS - missing;
};
