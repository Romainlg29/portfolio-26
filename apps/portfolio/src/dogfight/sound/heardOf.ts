import type { Thump } from "../airfields/Landing";
import type { FightEvent, Side } from "../net/messages";

/** Where a sound from outside is half as loud as at the seat. */
const LAUNCH_METERS = 160;
/** A blast carries further, and is dull by then. */
const BOOM_METERS = 450;
/** Fainter than this, the engines are over it. */
const FAINTEST = 0.01;
/** Of the sound of a flare, as no charge burns in chaff. */
const CHAFF_SHARE = 0.6;

export type SoundName =
  | "launch"
  | "flare"
  | "round"
  | "missile"
  | "boom"
  | "farLaunch"
  | "sonicBoom"
  | "thunder"
  | "touchdown"
  | "scrape"
  | "tyreBurst"
  | "legBreaks";

/** One sound to make. */
export type Heard = Readonly<{
  name: SoundName;
  /** How much of it is left, up to 1 */
  share: number;
  /** Whether it is heard through the visitor's own jet, and not from outside */
  isAboard: boolean;
}>;

/** As fast as this, metres a second, a jet comes down as loud as it gets. */
const LANDS_LOUDEST_AT = 5;

const THUMPS = {
  wheel: "touchdown",
  skin: "scrape",
  burst: "tyreBurst",
  leg: "legBreaks",
} as const satisfies Record<Thump["kind"], SoundName>;

/** What the pilot hears of the ground. What breaks is always as loud. */
export const heardOfThump = ({ kind, sinks }: Thump): Heard => ({
  name: THUMPS[kind],
  share:
    kind === "burst" || kind === "leg"
      ? 1
      : Math.min(Math.sqrt(sinks / LANDS_LOUDEST_AT), 1),
  isAboard: true,
});

/** How much of a sound is left from so far off. */
export const nearness = (meters: number, halfMeters = LAUNCH_METERS): number =>
  1 / (1 + (meters / halfMeters) ** 2);

/** A sound that comes through the jet itself. */
export const aboard = (name: SoundName): Heard => ({
  name,
  share: 1,
  isAboard: true,
});

const outside = (name: SoundName, share: number): Heard | null =>
  share < FAINTEST ? null : { name, share, isAboard: false };

/**
 * What the pilot hears of something that happens. Of a hit on the other jet
 * there is nothing: a missile's end sounds the same whether it has hit.
 * @param side The visitor's
 * @param meters How far off it happens
 */
export const heardOf = (
  event: FightEvent,
  side: Side,
  meters: number,
): Heard | null => {
  switch (event.type) {
    case "launched":
      return event.by === side
        ? aboard("launch")
        : outside("farLaunch", nearness(meters));
    case "decoyReleased":
      return event.by === side ? aboard("flare") : null;
    case "chaffReleased":
      return event.by === side
        ? { ...aboard("flare"), share: CHAFF_SHARE }
        : null;
    case "hit":
      if (event.on !== side) return null;

      return aboard(event.weapon === "gun" ? "round" : "missile");
    case "missileEnded":
    case "targetDowned":
      return outside("boom", nearness(meters, BOOM_METERS));
    case "downed":
      return null;
  }
};
