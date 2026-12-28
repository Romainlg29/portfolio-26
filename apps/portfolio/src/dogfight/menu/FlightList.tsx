import { type FC, useCallback, useState } from "react";
import type { Dogfight } from "../combat/Dogfight";
import type { ListedFlight } from "../flights/flight";
import { useFlightReplay } from "../replay/useFlightReplay";
import {
  describeLength,
  describeMoment,
  describeOpponent,
  describeScore,
} from "./flightWords";
import { useFlights } from "./useFlights";
import { WatchKey } from "./WatchKey";

/** The rest is there when it is asked for. */
const FEW = 5;

const FlightRow: FC<{ dogfight: Dogfight; flight: ListedFlight }> = ({
  dogfight,
  flight,
}) => {
  const opponent = describeOpponent(flight.opponent);
  const moment = describeMoment(flight.endedAt);

  return (
    <li>
      <p>
        <strong>{opponent}</strong>
        <span>
          {describeScore(flight)}, {describeLength(flight.seconds)}, {moment}
        </span>
      </p>
      <WatchKey
        dogfight={dogfight}
        flight={flight}
        label={`Replay: ${opponent}, ${moment}`}
      >
        Replay
      </WatchKey>
    </li>
  );
};

/** Whether the flight that the visitor comes back from is further down. */
const isBackFromFurther = (flights: readonly ListedFlight[]): boolean => {
  const { watched } = useFlightReplay.getState();

  return flights.findIndex(({ key }) => key === watched) >= FEW;
};

const Rows: FC<{ dogfight: Dogfight; flights: readonly ListedFlight[] }> = ({
  dogfight,
  flights,
}) => {
  const [isAll, setIsAll] = useState(() => isBackFromFurther(flights));
  const showAll = useCallback(() => setIsAll(true), []);

  return (
    <>
      <ul className="flights">
        {(isAll ? flights : flights.slice(0, FEW)).map((flight) => (
          <FlightRow key={flight.key} dogfight={dogfight} flight={flight} />
        ))}
      </ul>
      {!isAll && flights.length > FEW && (
        <button type="button" className="word" onClick={showAll}>
          Show all {flights.length} flights
        </button>
      )}
    </>
  );
};

/** What was flown before, to be seen again from its start to its end. */
export const FlightList: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const { flights, isPartial } = useFlights(dogfight);

  return (
    <section>
      <h2>Flights</h2>
      {flights === null && <p role="status">Looking for your flights</p>}
      {flights?.length === 0 && !isPartial && (
        <p>Your flights are kept here once you have flown.</p>
      )}
      {flights && flights.length > 0 && (
        <Rows dogfight={dogfight} flights={flights} />
      )}
      {isPartial && (
        <p role="status">The server does not say which flights it has.</p>
      )}
    </section>
  );
};
