import { isStormy } from "./airOf";
import type { Sky } from "../net/messages";
import { createShares } from "../scene/random";

/** One stroke at most in so long: no more flashes than eyes can take. */
const EVERY_SECONDS = 6;
const CHANCE = 0.6;
/** Anywhere over the arena and round it. */
const REACH_METERS = 14_000;
/** It strikes twice down the same way, the second time weaker. */
const PULSES = [
  { at: 0, strength: 1 },
  { at: 0.16, strength: 0.55 },
] as const;
const FADES_SECONDS = 0.09;
const SHOWN_SECONDS = 0.7;
/** From here on it lights the air half as much. */
const HALF_LIGHT_METERS = 6500;

export type Stroke = {
  /** Which one it is, in this fight */
  id: number;
  /** Seconds of the fight */
  startsAt: number;
  x: number;
  z: number;
  /** How far it is turned about itself, for no two to look the same */
  turn: number;
};

/** The stroke of some seconds of a fight, if there is one. */
const createStroke = (slot: number): Stroke | null => {
  const random = createShares(slot * 7919 + 13);

  // What comes first out of near seeds is much alike
  random();
  random();
  if (random() > CHANCE) return null;

  return {
    id: slot,
    startsAt: (slot + random() * 0.8) * EVERY_SECONDS,
    x: (random() * 2 - 1) * REACH_METERS,
    z: (random() * 2 - 1) * REACH_METERS,
    turn: random() * Math.PI * 2,
  };
};

/**
 * The lightning of a fight. It goes by the fight's own clock alone, so both
 * pilots see the same, and so does who watches the flight again.
 */
export class Lightning {
  protected _slot = -1;
  protected _stroke: Stroke | null = null;

  /**
   * The last stroke there was, also a while after it is out: it is heard later.
   * @param seconds Of the fight
   * @hot
   */
  at(sky: Sky, seconds: number): Stroke | null {
    if (!isStormy(sky)) return null;

    const slot = Math.floor(seconds / EVERY_SECONDS);

    if (slot !== this._slot) {
      this._slot = slot;
      this._stroke = createStroke(slot);
    }

    return this._stroke && seconds >= this._stroke.startsAt
      ? this._stroke
      : null;
  }
}

/** How bright a stroke is so long after it began, 0 to 1. */
export const brightnessOf = (seconds: number): number => {
  if (seconds < 0 || seconds > SHOWN_SECONDS) return 0;

  let brightness = 0;

  for (const { at, strength } of PULSES) {
    if (seconds < at) continue;

    brightness = Math.max(
      brightness,
      strength * Math.exp((at - seconds) / FADES_SECONDS),
    );
  }

  return brightness;
};

/** How much of it lights the air round an eye so far off. */
export const reachOf = (meters: number): number =>
  1 / (1 + (meters / HALF_LIGHT_METERS) ** 2);
