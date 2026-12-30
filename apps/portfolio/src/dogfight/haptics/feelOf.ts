import type { Combat } from "../combat/Combat";
import type { FightEvent, Side } from "../net/messages";
import {
  buffetOf,
  isWingTooFast,
  stallShareOf,
  strainOf,
} from "../scene/buffet";
import type { Thump } from "../airfields/Landing";
import type { FeelName } from "./feels";

/** A pull that is hard for the jet too, in g. */
const HARD_LOAD = 7;
/** Less of a torn jet's shaking is for the eyes alone. */
const LEAST_BUFFET = 0.25;

/**
 * What the pilot feels of something that happens, or null.
 * @param side The visitor's
 */
export const feelOf = (event: FightEvent, side: Side): FeelName | null => {
  if (event.type === "launched") return event.by === side ? "launch" : null;
  if (event.type !== "hit" || event.on !== side) return null;

  return event.weapon === "gun" ? "round" : "struck";
};

/** From here on a landing is a blow and no bump, metres a second. */
const HARD_SINK = 2.5;

/** What the pilot feels of the ground. */
export const feelOfThump = ({ kind, sinks }: Thump): FeelName =>
  kind === "leg" || kind === "burst" || sinks > HARD_SINK
    ? "struck"
    : "touchdown";

/** What goes on by itself. Each is felt for as long as it is so. */
export type Going = Readonly<Record<"warning" | "gun" | "buffet", boolean>>;

export const readGoing = ({
  view,
  own,
  shown,
  isGunFiring,
  landing,
}: Pick<
  Combat,
  "view" | "own" | "shown" | "isGunFiring" | "landing"
>): Going => {
  if (view?.phase !== "live" || own.isPilotOut) {
    return { warning: false, gun: false, buffet: false };
  }

  const { airframe, damage } = shown.own;

  return {
    warning: view.sensors.missileWarnings.length > 0,
    gun: isGunFiring,
    buffet:
      landing.grinds > 0 ||
      stallShareOf(own.angleOfAttackRadians) > 0 ||
      own.loadFactor >= HARD_LOAD ||
      strainOf(shown.own.health, own.loadFactor) > 0 ||
      isWingTooFast(view) ||
      buffetOf(airframe, damage) >= LEAST_BUFFET,
  };
};
