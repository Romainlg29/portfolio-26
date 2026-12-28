import type { Dogfight } from "../../combat/Dogfight";
import type { ListedFlight } from "../../flights/flight";
import {
  describeLength,
  describeMoment,
  describeOpponent,
  describeScore,
} from "../../menu/flightWords";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { watchFlight } from "../../replay/watchFlight";
import { type LiveKey, partOf, type ReadPage } from "../liveBoard";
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

const flightKey = (dogfight: Dogfight, flight: ListedFlight): LiveKey => {
  const { isLoading, press } = watchKey(dogfight, flight);
  const opponent = describeOpponent(flight.opponent);
  const moment = describeMoment(flight.endedAt);
  const score = describeScore(flight);

  return {
    id: `flight-${flight.key}`,
    name: opponent,
    value: isLoading
      ? "Loading"
      : `${score} ${describeLength(flight.seconds)}, ${moment}`,
    spoken: `Replay: ${opponent}, ${score}, ${moment}`,
    press,
  };
};

const readLines = ({ flights, isPartial }: FlightList): readonly string[] => {
  if (flights === null) return ["Looking for your flights."];

  return [
    flights.length > 0
      ? "Press a flight to see it again."
      : "Your flights are kept here once you have flown.",
    ...(isPartial ? ["The server does not say which flights it has."] : []),
  ];
};

/** What was flown before, to be seen again from its start to its end. */
export const readFlights: ReadPage = ({ dogfight, isCompact }) => {
  const { list } = useBoard.getState();
  const flights = list.flights ?? [];
  const { shown, pager } = partOf(flights, isCompact ? 4 : 6);
  const { failed } = useFlightReplay.getState();

  return {
    title: "Your flights",
    lines: readLines(list),
    alert: flights.some(({ key }) => key === failed) ? CANNOT_SHOW : null,
    groups: [
      {
        columns: isCompact ? 1 : 3,
        keys: shown.map((flight) => flightKey(dogfight, flight)),
      },
      { columns: isCompact ? 2 : 6, keys: pager },
    ],
  };
};
