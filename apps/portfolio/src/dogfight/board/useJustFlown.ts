import { useEffect, useState } from "react";
import { useDogfight } from "../combat/useDogfight";
import type { ListedFlight } from "../flights/flight";
import { findJustFlown } from "../flights/findJustFlown";
import { readCaller } from "../net/caller";
import { fetchFlights } from "../net/flightServer";
import { serverAddress } from "../serverAddress";

/** The server writes it down after it has said how it ended. */
const ASKS_AFTER_MILLISECONDS = [500, 3000, 8000];

/** The fight against somebody that has just ended, once the server has it. */
export const useJustFlown = (): ListedFlight | null => {
  const isOver = useDogfight((state) => state.stage === "debrief");
  const mode = useDogfight((state) => state.mode);
  const opponent = useDogfight((state) => state.opponent?.callsign);
  const pilot = useDogfight((state) => state.pilot?.id);
  const [found, setFound] = useState<ListedFlight | null>(null);

  useEffect(() => {
    const address = serverAddress();

    if (!isOver || !mode || mode === "training" || address === null) return;
    if (pilot === undefined) return;
    if (opponent === undefined && mode !== "room") return;

    const stopping = new AbortController();
    const { signal } = stopping;
    const ask = async (): Promise<void> => {
      try {
        const listed = await fetchFlights(
          address,
          { pilot, caller: readCaller() },
          signal,
        );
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
      setFound(null);
    };
  }, [isOver, mode, opponent, pilot]);

  return found;
};
