import {
  ENGINE_SIDES,
  type EngineReadings,
  type EngineSide,
  type JetEngineReadings,
} from "../engines";
import { exitMeters } from "./nozzle";

/** The igniters flash first: only then does the flame come out, this fast. */
const CATCHES_SECONDS = 0.05;
const CAUGHT_SECONDS = 0.3;
/** What of the fuel must burn for a flame to hold: under it, it shrinks away. */
const HOLDS_SHARE = 0.08;
/** The shortest reheat, of a whole one: its first zone. */
const FIRST_ZONE = 0.25;
/** How far it shoots past what its fuel holds, and how soon it is back. */
const SURGE = 0.15;
const SURGE_SECONDS = 0.13;
const REHEAT_LIGHTS_PER_SECOND = 1.1;
/** The most that is drawn: a whole reheat, and the surge over it. */
export const MOST_POWER = 1.2;

/** A whole flame, in nozzle radii, to where the last of it is lost. */
export const LONGEST_RADII = 34;
/** Its length and light by its power: `plumeLook` draws by the same numbers. */
export const LENGTH_CURVE = [0.6, 0.4] as const;
export const LIGHT_CURVE = [1.35, -0.35] as const;
/** What the igniters' flash gives, of a whole flame's light. */
export const FLASH_LIGHT = 0.45;

/** How far behind its nozzle a flame ends, in nozzle radii. */
export const flameRadii = (power: number): number =>
  LONGEST_RADII * power * (LENGTH_CURVE[0] + LENGTH_CURVE[1] * power);

/** How bright it is, about 1 for a whole one. */
export const flameLight = (power: number): number =>
  power * (LIGHT_CURVE[0] + LIGHT_CURVE[1] * power);

const smooth = (low: number, high: number, value: number): number => {
  const share = Math.min(1, Math.max(0, (value - low) / (high - low)));

  return share * share * (3 - 2 * share);
};

/**
 * One engine's flame as it is drawn. The fuel does not tell it by itself: it
 * flashes, takes root, grows aft and shoots a little too far. All that it
 * lights asks here, so nothing is lit before there is a flame to light it.
 */
export class FlameFront {
  /** 0 is none, 1 a whole one that has settled */
  power = 0;
  /** What it gives, the flash up its nozzle included */
  light = 0;
  /** How far behind the nozzle it ends */
  meters = 0;
  protected _secondsLit = 0;
  protected _surge = 0;
  protected _lastShare = 0;

  /**
   * @param flash Of the igniters, 0 to 1
   * @hot
   */
  step(
    deltaSeconds: number,
    { reheatShare, throttle }: Readonly<EngineReadings>,
    flash: number,
  ): void {
    if (deltaSeconds > 0) this._burn(deltaSeconds, reheatShare);
    this._show(reheatShare, throttle, flash);
  }

  /** As it is once all has settled, for who asked for less motion. */
  settle({ reheatShare, throttle }: Readonly<EngineReadings>): void {
    this._secondsLit = Number.POSITIVE_INFINITY;
    this._surge = 0;
    this._lastShare = reheatShare;
    this._show(reheatShare, throttle, 0);
  }

  /** @hot */
  protected _burn(deltaSeconds: number, reheatShare: number): void {
    const rise = (reheatShare - this._lastShare) / deltaSeconds;
    const pushed = (Math.max(0, rise) / REHEAT_LIGHTS_PER_SECOND) * SURGE;

    this._secondsLit = reheatShare > 0 ? this._secondsLit + deltaSeconds : 0;
    this._surge +=
      (Math.min(SURGE, pushed) - this._surge) *
      (1 - Math.exp(-deltaSeconds / SURGE_SECONDS));
    this._lastShare = reheatShare;
  }

  /** @hot */
  protected _show(reheatShare: number, throttle: number, flash: number): void {
    const held = Math.min(1, reheatShare / HOLDS_SHARE);
    const caught = smooth(CATCHES_SECONDS, CAUGHT_SECONDS, this._secondsLit);
    const fed = FIRST_ZONE + (1 - FIRST_ZONE) * reheatShare + this._surge;

    this.power = Math.min(MOST_POWER, fed * held * caught);
    this.light =
      flameLight(this.power) + (reheatShare > 0 ? flash * FLASH_LIGHT : 0);
    this.meters = flameRadii(this.power) * exitMeters(throttle);
  }
}

/** The flames of both engines. */
export class FlameFronts {
  readonly left = new FlameFront();
  readonly right = new FlameFront();

  /** @hot */
  step(
    deltaSeconds: number,
    readings: Readonly<JetEngineReadings>,
    flash: number,
  ): void {
    for (const side of ENGINE_SIDES) {
      this[side].step(deltaSeconds, readings[side], flash);
    }
  }

  settle(readings: Readonly<JetEngineReadings>): void {
    for (const side of ENGINE_SIDES) this[side].settle(readings[side]);
  }
}

/** What of a flame others are lit by. */
export type DrawnFlames = Readonly<
  Record<EngineSide, Readonly<Pick<FlameFront, "light" | "meters">>>
>;
