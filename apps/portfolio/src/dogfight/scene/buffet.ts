import {
  type Airframe,
  type Damage,
  ENGINES,
  isLost,
  type Part,
  type System,
  systemOf,
  wholenessOf,
} from "../combat/parts";
import type { View } from "../net/messages";

/**
 * The air breaks away from the wing before it stalls, and shakes the jet: from
 * where `wind.rs` of the rules has it do so.
 */
const SHAKES_FROM_RADIANS = 0.28;
const SHAKES_FULLY_RADIANS = 0.4;

/**
 * How near the wing is to its stall, from 0 to 1, once it shakes.
 * @hot
 */
export const stallShareOf = (angleOfAttackRadians: number): number =>
  Math.min(
    Math.max(
      (angleOfAttackRadians - SHAKES_FROM_RADIANS) /
        (SHAKES_FULLY_RADIANS - SHAKES_FROM_RADIANS),
      0,
    ),
    1,
  );

/** Whether the jet goes faster than its wings bear, or all but. */
export const isWingTooFast = (
  view: Pick<View, "you" | "phase"> | null,
): boolean =>
  view?.phase === "live" && view.you.overspeeds.includes("airframe");

/** How much each spoils the flow of air once it is gone. */
const TORN_PARTS: readonly (readonly [Part, number])[] = [
  ["leftWing", 1],
  ["rightWing", 1],
  ["nose", 0.4],
];
const TORN_SYSTEMS: readonly (readonly [System, number])[] = [
  ["leftElevon", 0.5],
  ["rightElevon", 0.5],
  ["rudders", 0.5],
];

/**
 * How much the air tears at what is broken, from 0 to 1, at full speed.
 * @hot
 */
export const buffetOf = (airframe: Airframe, damage: Damage): number => {
  let torn = 0;

  for (let index = 0; index < TORN_PARTS.length; index += 1) {
    const row = TORN_PARTS[index]!;

    torn += (1 - wholenessOf(airframe, row[0])) * row[1];
  }
  for (let index = 0; index < TORN_SYSTEMS.length; index += 1) {
    const row = TORN_SYSTEMS[index]!;

    torn += (1 - systemOf(damage, row[0])) * row[1];
  }

  return Math.min(torn, 1);
};

const FULL_HEALTH = 100;
/** As `innards.rs` of the rules has it: what a hull bears, broken and whole, in g. */
const BROKEN_HULL_BEARS = 5;
const HULL_BEARS = 13;
/** It groans from so many g before that. */
const GROANS_BEFORE = 3;

/**
 * How near the hull is to giving way, from 0 to 1, by what is left of it.
 * @hot
 */
export const strainOf = (health: number, loadFactor: number): number => {
  const bears = BROKEN_HULL_BEARS + (HULL_BEARS * health) / FULL_HEALTH;
  const past = Math.abs(loadFactor) - bears + GROANS_BEFORE;

  return Math.min(Math.max(past / GROANS_BEFORE, 0), 1);
};

/** Bearings without oil, from this little on. */
const DRY_OIL = 0.2;
const DRY_ROUGHNESS = 0.6;

/**
 * How unevenly the engines run, from 0 to 1. One that stopped shakes nothing.
 * @hot
 */
export const roughnessOf = (airframe: Airframe, damage: Damage): number => {
  let roughest = 0;

  for (let index = 0; index < ENGINES.length; index += 1) {
    const engine = ENGINES[index]!;

    if (isLost(airframe, engine)) continue;

    // The fires of the engines come first, in the same order
    roughest = Math.max(
      roughest,
      1 - wholenessOf(airframe, engine),
      damage.fires[index]!,
      damage.oil[index]! < DRY_OIL ? DRY_ROUGHNESS : 0,
    );
  }

  return roughest;
};
