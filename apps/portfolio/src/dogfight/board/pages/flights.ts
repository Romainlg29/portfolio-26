import type { PictureName } from "@/deck/board";
import type { Dogfight } from "../../combat/Dogfight";
import type { ListedFlight } from "../../flights/flight";
import {
  describeMoment,
  describeOpponent,
  describeScore,
  isAlone,
} from "../../menu/flightWords";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { watchFlight } from "../../replay/watchFlight";
import {
  type LiveKey,
  type LivePage,
  partOf,
  type ReadPage,
} from "../liveBoard";
import { type FlightList, useBoard } from "../useBoard";

export const CANNOT_SHOW = "This flight cannot be shown.";

/** Shows a whole flight again. */
export const watchKey = (
  dogfight: Dogfight,
  flight: ListedFlight,
): Pick<LiveKey, "press"> & { isLoading: boolean } => ({
  isLoading: useFlightReplay.getState().loading === flight.key,
  press: () => void watchFlight(dogfight, flight),
});

/** How it went, and nothing of that for a flight that was only left. */
const pictureOf = ({ opponent, score, ending }: ListedFlight): PictureName => {
  if (isAlone(opponent)) return "playground";

  return ending === null || score === null ? "leave" : score;
};

const flightKey = (dogfight: Dogfight, flight: ListedFlight): LiveKey => {
  const { isLoading, press } = watchKey(dogfight, flight);
  const opponent = describeOpponent(flight.opponent);
  const moment = describeMoment(flight.endedAt);
  const score = describeScore(flight);
  // A flight alone is neither won nor lost
  const told = isAlone(flight.opponent) ? moment : `${score}, ${moment}`;

  return {
    id: `flight-${flight.key}`,
    name: isAlone(flight.opponent) ? opponent : flight.opponent,
    picture: pictureOf(flight),
    note: isLoading ? "Loading" : told,
    spoken: `Replay: ${opponent}, ${told}`,
    press,
  };
};

const readNone = ({ flights }: FlightList): LivePage["hero"] => {
  if (flights === null) return { picture: "search", text: "One moment" };

  return flights.length === 0
    ? { picture: "playground", text: "None yet" }
    : null;
};

/** What was flown before, to be seen again from its start to its end. */
export const readFlights: ReadPage = ({ dogfight, isCompact }) => {
  const { list } = useBoard.getState();
  const flights = list.flights ?? [];
  const { shown, pager } = partOf(flights, isCompact ? 4 : 6);
  const { failed } = useFlightReplay.getState();

  return {
    title: "Your flights",
    hero: readNone(list),
    lines: list.isPartial ? ["The server did not send its flights."] : [],
    alert: flights.some(({ key }) => key === failed) ? CANNOT_SHOW : null,
    tabs: pager,
    groups: [
      {
        columns: isCompact ? 2 : 3,
        keys: shown.map((flight) => flightKey(dogfight, flight)),
      },
    ],
  };
};
