import type { FlightHeader } from "../flights/readHeader";
import type { Marks } from "./useFlightReplay";

const STEPS_PER_SECOND = 60;
/** Rounds hit in bursts, and what is closer than this is one mark. */
const APART = 1 / 200;

/** When missiles left and when something was hit, as shares of the flight. */
export const markFlight = (
  events: FlightHeader["events"],
  startSeconds: number,
  endSeconds: number,
): Marks => {
  const sharesOf = (wanted: string): readonly number[] => {
    const shares: number[] = [];

    for (const [step, { type }] of events) {
      const seconds = step / STEPS_PER_SECOND - startSeconds;
      const share = Math.min(Math.max(seconds / endSeconds, 0), 1);

      if (type !== wanted) continue;
      if (share - (shares.at(-1) ?? -1) >= APART) shares.push(share);
    }

    return shares;
  };

  return { launches: sharesOf("launched"), hits: sharesOf("hit") };
};
