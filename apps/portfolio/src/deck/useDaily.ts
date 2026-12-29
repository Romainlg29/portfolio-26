import * as z from "zod/mini";
import { create } from "zustand";

const STORAGE_KEY = "dogfight-daily";
const MILLISECONDS_A_DAY = 24 * 60 * 60 * 1000;

const saved = z.object({
  day: z.int().check(z.nonnegative()),
  seconds: z.number().check(z.positive()),
  streak: z.int().check(z.positive()),
});

/** The last day whose challenge was flown to its end. */
export type FlownDay = {
  day: number;
  /** The best of that day */
  seconds: number;
  /** How many days in a row, that one among them */
  streak: number;
};

/** Which day it is, counted since 1970: it is the same one all over the world. */
export const todayIs = (): number =>
  Math.floor(Date.now() / MILLISECONDS_A_DAY);

const readSaved = (): FlownDay | null => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "");

    return z.parse(saved, kept);
  } catch {
    // Nothing yet, spoilt, or a browser that keeps nothing
    return null;
  }
};

/** How the visitor does in the daily challenge. With a combat server it is that one's word. */
export const useDaily = create<{ last: FlownDay | null }>()(() => ({
  last: readSaved(),
}));

/** Their best on a day, or null while they have not done it. */
export const bestOf = (day: number): number | null => {
  const { last } = useDaily.getState();

  return last?.day === day ? last.seconds : null;
};

/** How many days in a row it was flown. It lasts until a whole day was left out. */
export const streakOn = (day: number): number => {
  const { last } = useDaily.getState();

  return last && last.day >= day - 1 ? last.streak : 0;
};

/** Keeps this one, or that there was none yet. */
export const takeDaily = (last: FlownDay | null): void => {
  useDaily.setState({ last });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(last));
  } catch {
    // Then only for as long as the page is open
  }
};

/**
 * Takes in a challenge that was flown to its end.
 * @returns Whether it is the best of that day
 */
export const keepDaily = (day: number, seconds: number): boolean => {
  const { last } = useDaily.getState();
  const isSameDay = last?.day === day;

  // One from before midnight, after today's was flown: that is counted already
  if (last && (last.day > day || (isSameDay && last.seconds <= seconds))) {
    return false;
  }

  const streak = isSameDay ? last.streak : streakOn(day) + 1;
  takeDaily({ day, seconds, streak });

  return true;
};
