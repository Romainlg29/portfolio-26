import { type Paint, wornPaint } from "@/deck/useLook";
import { placeOf, SEATS, seatOf, type Who } from "../combat/seats";
import type { ListedFlight } from "../flights/flight";
import type { FlightHeader } from "../flights/readHeader";
import { botPaintOf } from "../net/bots";
import { type Side, SIDES } from "../net/messages";

export type Team = "own" | "friend" | "foe";

/** A jet of a flight that is shown again, by the seat that it is drawn in. */
export type FilmedJet = {
  who: Who;
  callsign: string;
  team: Team;
};

/** Among many, a jet that was lost while others flew on. */
export type Loss = {
  /** From the start of the flight */
  seconds: number;
  who: Who;
  /** Who hit it last, if anybody did */
  by: Who | null;
};

/** What is known of a flight beside its recording, for it to be shown again. */
export type Flown = Pick<
  ListedFlight,
  "side" | "opponent" | "players" | "paints" | "pilot"
>;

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
  { side, opponent, players, pilot = "You" }: Flown,
): readonly FilmedJet[] => {
  const teams = teamsOf(header, side);
  const jets = SEATS.filter((who) => teams.has(who)).map((who): FilmedJet => {
    if (who === "own") return { who, callsign: pilot, team: "own" };

    const isFriend = teams.get(who) === teams.get("own");

    return {
      who,
      callsign: players[placeOf(who, side)] ?? opponent,
      team: isFriend ? "friend" : "foe",
    };
  });

  return header.rangeHasTargets === false ? jets.slice(0, 1) : jets;
};

/**
 * How each jet of a flight was painted, by its seat. A flight from before that
 * was kept has the visitor in what they wear now, and a bot in what it always
 * wears.
 */
export const paintsOf = ({
  side,
  opponent,
  paints,
  pilot,
}: Omit<Flown, "players">): ReadonlyMap<Who, Paint> =>
  new Map(
    SEATS.map((who) => {
      const known = paints[placeOf(who, side)];
      const own = pilot === undefined ? wornPaint() : "grey";
      const likely = who === "own" ? own : botPaintOf(opponent);

      return [who, known ?? likely] as const;
    }),
  );
