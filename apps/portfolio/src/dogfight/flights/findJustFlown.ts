import type { ListedFlight, ServerFlight } from "./flight";
import { listServer } from "./mergeFlights";

const MILLISECONDS = 1000;
/** The clocks of two machines are not quite the same. */
const JUST_NOW_SECONDS = 120;

type Fight = {
  mode: ServerFlight["mode"];
  /** Among many there is not one */
  opponent: string | undefined;
};

/**
 * Finds the fight that has just been flown among those of the server.
 * @param now Milliseconds, as `Date.now`
 */
export const findJustFlown = (
  flights: readonly ServerFlight[],
  { mode, opponent }: Fight,
  now: number,
): ListedFlight | null => {
  const found = flights.find(
    (flight) =>
      flight.mode === mode &&
      (mode === "room" || flight.opponent === opponent) &&
      Math.abs(now / MILLISECONDS - flight.endedAt) < JUST_NOW_SECONDS,
  );

  return found ? listServer(found) : null;
};
