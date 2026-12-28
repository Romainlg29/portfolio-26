import { paceRound } from "../replay/slowMotion";
import type { Section } from "../replay/useFlightReplay";

/** What a clip shows of a flight, in seconds from the flight's start. */
export type ClipPlan = {
  fromSeconds: number;
  untilSeconds: number;
  /** The loss it is about, or null for a moment without one */
  killSeconds: number | null;
};

const BEFORE_KILL_SECONDS = 4;
const AFTER_KILL_SECONDS = 3.5;
/** A kill this near to where the replay is, is what the visitor means. */
const KILL_WITHIN_SECONDS = 12;
/** On both sides of a moment without a kill. */
const AROUND_SECONDS = 5;
/** This early, or at its end, a replay was not taken to any moment yet. */
const EARLY_SECONDS = 10;
const LATE_SECONDS = 1;

/** A longer one takes a phone's memory, and nobody's patience. */
export const LONGEST_CLIP_SECONDS = 60;

const nearTo = (seconds: number, kills: readonly number[]): number | null => {
  const apartFrom = (kill: number): number => Math.abs(kill - seconds);

  return (
    kills
      .filter((kill) => apartFrom(kill) < KILL_WITHIN_SECONDS)
      .toSorted((one, other) => apartFrom(one) - apartFrom(other))[0] ?? null
  );
};

/**
 * Chooses what is worth a clip: the kill near to where the replay is, the
 * last one if it was not taken anywhere, or else what is shown just there.
 * @param kills When jets were lost
 * @param ownKills Among many: those of them that come before all others
 */
export const planClip = (
  seconds: number,
  endSeconds: number,
  kills: readonly number[],
  ownKills: readonly number[] = [],
): ClipPlan => {
  const isUntouched =
    seconds < EARLY_SECONDS || seconds > endSeconds - LATE_SECONDS;
  const choose = (from: readonly number[]): number | null =>
    nearTo(seconds, from) ?? (isUntouched ? (from.at(-1) ?? null) : null);
  const kill = choose(ownKills) ?? choose(kills);

  if (kill !== null) {
    return {
      fromSeconds: Math.max(kill - BEFORE_KILL_SECONDS, 0),
      untilSeconds: kill + AFTER_KILL_SECONDS,
      killSeconds: kill,
    };
  }

  const untilSeconds = Math.min(seconds + AROUND_SECONDS, endSeconds);

  return {
    fromSeconds: Math.max(untilSeconds - 2 * AROUND_SECONDS, 0),
    untilSeconds: Math.min(
      Math.max(untilSeconds, 2 * AROUND_SECONDS),
      endSeconds,
    ),
    killSeconds: null,
  };
};

/**
 * How fast the flight goes by in the clip.
 * @hot
 */
export const paceAt = (seconds: number, { killSeconds }: ClipPlan): number =>
  killSeconds === null ? 1 : paceRound(seconds - killSeconds);

/** What the visitor marked themselves, from its start if it is too long. */
export const planSection = (
  { fromSeconds, untilSeconds }: Section,
  kills: readonly number[],
): ClipPlan => {
  const until = Math.min(untilSeconds, fromSeconds + LONGEST_CLIP_SECONDS);

  return {
    fromSeconds,
    untilSeconds: until,
    killSeconds:
      kills.findLast((kill) => kill >= fromSeconds && kill <= until) ?? null,
  };
};
