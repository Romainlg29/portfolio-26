import { useEffect, useState } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { ListedFlight } from "../flights/flight";
import { mergeFlights } from "../flights/mergeFlights";
import { fetchFlights } from "../net/flightServer";
import { serverAddress } from "../serverAddress";

type FlightList = {
  /** Null until those of this browser are read */
  flights: readonly ListedFlight[] | null;
  /** Whether the server did not say which it has */
  isPartial: boolean;
};

const NOTHING_YET: FlightList = { flights: null, isPartial: false };

/** The flights of this browser at once, and those of the server once it answers. */
export const useFlights = ({ flights }: Dogfight): FlightList => {
  const pilot = useDogfight((state) => state.pilot?.id);
  const [list, setList] = useState(NOTHING_YET);

  useEffect(() => {
    const stopping = new AbortController();
    const { signal } = stopping;
    const address = serverAddress();
    const show = (shown: FlightList): void => {
      if (!signal.aborted) setList(shown);
    };
    const read = async (): Promise<void> => {
      const local = mergeFlights(await flights.list(), []);

      show({ flights: local, isPartial: false });
      if (address === null || pilot === undefined) return;

      try {
        const server = await fetchFlights(address, pilot, signal);

        // Read again: one can have been sent in meanwhile
        const merged = mergeFlights(await flights.list(), server);

        show({ flights: merged, isPartial: false });
      } catch {
        show({ flights: local, isPartial: true });
      }
    };

    void read();

    return () => stopping.abort();
  }, [flights, pilot]);

  return list;
};
