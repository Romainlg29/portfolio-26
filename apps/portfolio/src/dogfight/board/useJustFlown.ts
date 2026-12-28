import { useEffect, useState } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { ListedFlight } from "../flights/flight";
import { findJustFlown } from "../flights/findJustFlown";
import { fetchFlights } from "../net/flightServer";
import { serverAddress } from "../serverAddress";

/** The server writes it down after it has said how it ended. */
const ASKS_AFTER_MILLISECONDS = [500, 3000, 8000];

/**
 * The fight that the visitor comes from, once there is a recording of it to be
 * had. A trained one is here, and one against somebody is at the server.
 */
export const useJustFlown = ({ flights }: Dogfight): ListedFlight | null => {
  const mode = useDogfight((state) => state.mode);
  const opponent = useDogfight((state) => state.opponent?.callsign);
  const pilot = useDogfight((state) => state.pilot?.id);
  const [found, setFound] = useState<ListedFlight | null>(null);

  useEffect(() => {
    const address = serverAddress();

    if (!mode || mode === "training" || address === null) return;
    if (pilot === undefined || opponent === undefined) return;

    const stopping = new AbortController();
    const { signal } = stopping;
    const ask = async (): Promise<void> => {
      try {
        const listed = await fetchFlights(address, pilot, signal);
        const flown = findJustFlown(listed, { mode, opponent }, Date.now());

        if (flown && !signal.aborted) setFound(flown);
      } catch {
        // The end of it is shown again without that
      }
    };
    const timers = ASKS_AFTER_MILLISECONDS.map((after) =>
      setTimeout(() => void ask(), after),
    );

    return () => {
      for (const timer of timers) clearTimeout(timer);
      stopping.abort();
    };
  }, [mode, opponent, pilot]);

  return mode === "training" ? flights.last : found;
};
