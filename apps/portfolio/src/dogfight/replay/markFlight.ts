import type { FlightHeader } from "../flights/readHeader";
import { seatOf } from "../combat/seats";
import type { Side } from "../net/messages";
import type { Launch, Marks } from "./useFlightReplay";

const STEPS_PER_SECOND = 60;
/** Rounds hit in bursts, and what is closer than this is one mark. */
const APART = 1 / 200;

/** Each missile that left, and when, in seconds from the start of the flight. */
export const launchesOf = (
  events: FlightHeader["events"],
  startSeconds: number,
  side: Side,
): readonly Launch[] =>
  events.flatMap(([step, { type, missile, by }]) =>
    type === "launched" && missile !== undefined && by
      ? [
          {
            missile,
            seconds: step / STEPS_PER_SECOND - startSeconds,
            by: seatOf(by, side),
          },
        ]
      : [],
  );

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

/** When each target of a range went down, in seconds from the start. */
export const downedIn = (
  events: FlightHeader["events"],
  startSeconds: number,
): readonly number[] =>
  events.flatMap(([step, { type }]) =>
    type === "targetDowned" ? [step / STEPS_PER_SECOND - startSeconds] : [],
  );
