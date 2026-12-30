import type { Combat } from "../combat/Combat";
import {
  buffetOf,
  isWingTooFast,
  stallShareOf,
  strainOf,
} from "../scene/buffet";

/** The air that tears at what is broken, at full speed. */
const TORN_LEVEL = 0.8;
/** The same as the wing nears its stall, and in gusts of so many m/s. */
const STALL_LEVEL = 0.5;
const OVERSPEED_LEVEL = 0.6;
/** And as a broken hull is about to give way under a pull. */
const STRAIN_LEVEL = 0.8;
const GUST_LEVEL = 0.35;
const STRONG_GUSTS = 5;
/** And as it rolls, or slides on its skin. */
const ROLL_LEVEL = 0.4;
const GRIND_LEVEL = 0.9;
/** Of what the air does to a jet that is whole, how much comes and goes. */
const FLUTTERS = 0.5;

/**
 * How loud the air rumbles about the jet.
 * @param speedShare Of the speed at which it is loudest
 * @hot
 */
export const rumbleOf = (
  {
    own,
    shown,
    view,
    landing,
  }: Pick<Combat, "own" | "shown" | "view" | "landing">,
  speedShare: number,
): number => {
  const { airframe, damage, gusts } = shown.own;
  const torn =
    TORN_LEVEL * buffetOf(airframe, damage) * Math.min(speedShare, 1) ** 2;

  if (view?.phase !== "live") return torn;

  const rough = Math.min(gusts / STRONG_GUSTS, 1);
  const shaken =
    ROLL_LEVEL * landing.rolls +
    GRIND_LEVEL * landing.grinds +
    OVERSPEED_LEVEL * Number(isWingTooFast(view)) +
    STRAIN_LEVEL * strainOf(shown.own.health, own.loadFactor) +
    STALL_LEVEL * stallShareOf(own.angleOfAttackRadians) +
    GUST_LEVEL * rough * rough;

  return torn + shaken * (1 - FLUTTERS * Math.random());
};
