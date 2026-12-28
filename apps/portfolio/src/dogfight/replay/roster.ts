import { placeOf, SEATS, seatOf, type Who } from "../combat/seats";
import type { ListedFlight } from "../flights/flight";
import type { FlightHeader } from "../flights/readHeader";
import { type Side, SIDES } from "../net/messages";

const STEPS_PER_SECOND = 60;

/** A jet of a flight that is shown again, by the seat that it is drawn in. */
export type FilmedJet = {
  who: Who;
  callsign: string;
  team: "own" | "friend" | "foe";
};

/** Among many, a jet that was lost while others flew on. */
export type Loss = {
  /** From the start of the flight */
  seconds: number;
  who: Who;
  /** Who hit it last, if anybody did */
  by: Who | null;
};

type Flown = Pick<ListedFlight, "side" | "opponent" | "players">;

/** The team of each jet, by its seat. Between two each is its own. */
export const teamsOf = (
  { teams }: Pick<FlightHeader, "teams">,
  side: Side,
): ReadonlyMap<Who, Side> => {
  const all = teams.length > 0 ? teams : SIDES.slice(0, 2);

  return new Map(
    all.map((team, place) => [seatOf(SIDES[place]!, side), team] as const),
  );
};

/** Everybody in a flight, the visitor first. */
export const rosterOf = (
  header: FlightHeader,
  { side, opponent, players }: Flown,
): readonly FilmedJet[] => {
  const teams = teamsOf(header, side);
  const jets = SEATS.filter((who) => teams.has(who)).map((who): FilmedJet => {
    if (who === "own") return { who, callsign: "You", team: "own" };

    const isFriend = teams.get(who) === teams.get("own");

    return {
      who,
      callsign: players[placeOf(who, side)] ?? opponent,
      team: isFriend ? "friend" : "foe",
    };
  });

  return header.rangeHasTargets === false ? jets.slice(0, 1) : jets;
};

/** Who was lost on the way, in the order that it happened. */
export const lossesOf = (
  { events }: Pick<FlightHeader, "events">,
  side: Side,
  startSeconds: number,
): readonly Loss[] =>
  events.flatMap(([step, event]) =>
    event.type === "downed" && event.side !== undefined
      ? [
          {
            seconds: step / STEPS_PER_SECOND - startSeconds,
            who: seatOf(event.side, side),
            by: event.by ? seatOf(event.by, side) : null,
          },
        ]
      : [],
  );
