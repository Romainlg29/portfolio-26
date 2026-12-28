import { type Side, SIDES } from "../net/messages";

/** The jets beside the visitor's own. A fight between two has only the first. */
export const OTHERS = [
  "foe",
  "jet3",
  "jet4",
  "jet5",
  "jet6",
  "jet7",
  "jet8",
] as const;

/**
 * What draws a fight knows each jet by its seat. One keeps it for the whole
 * fight, whoever the visitor goes for, so its smoke and its trails stay with it.
 */
export const SEATS = ["own", ...OTHERS] as const;

export type Who = (typeof SEATS)[number];
export type Other = (typeof OTHERS)[number];

/** The seat of a jet, by its place in `SIDES`. */
export const seatAt = (place: number, own: Side): Who => {
  const ownPlace = SIDES.indexOf(own);

  if (place === ownPlace) return "own";

  return OTHERS[place < ownPlace ? place : place - 1]!;
};

/** The place in `SIDES` of the jet in a seat. */
export const placeOf = (who: Who, own: Side): number => {
  const ownPlace = SIDES.indexOf(own);

  if (who === "own") return ownPlace;

  const place = OTHERS.indexOf(who);

  return place < ownPlace ? place : place + 1;
};

/** The seat of a side, for a visitor who flies another or the same. */
export const seatOf = (side: Side, own: Side): Who =>
  seatAt(SIDES.indexOf(side), own);
