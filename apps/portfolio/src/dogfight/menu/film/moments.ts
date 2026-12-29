import type { FlightReplay } from "../../replay/FlightReplay";
import { type FlightMoment, isLandmark } from "../../replay/flightMoments";
import {
  type Section,
  SHOTS,
  SPEEDS,
  useFlightReplay,
} from "../../replay/useFlightReplay";

/** A little before it, to see it come. */
export const LEAD_SECONDS = 1.5;
/** Whoever has just gone to one wants the one before it. */
const APART_SECONDS = 0.4;
const SECTION_BEFORE_SECONDS = 4;
const SECTION_AFTER_SECONDS = 4;
export const SHORTEST_SECTION_SECONDS = 0.5;

const startOf = ({ seconds }: FlightMoment): number =>
  Math.max(seconds - LEAD_SECONDS, 0);

/** Goes to the next thing that happened, or back to the last one. */
export const goToMoment = (film: FlightReplay, way: 1 | -1): void => {
  const { flight } = useFlightReplay.getState();
  const starts = (flight?.moments ?? [])
    .filter((moment) => isLandmark(moment))
    .map((moment) => startOf(moment));
  const now = Math.min(film.seconds, film.endSeconds);
  const next =
    way === 1
      ? starts.find((start) => start > now + APART_SECONDS)
      : starts.findLast((start) => start < now - APART_SECONDS);

  // Before the first there is still the start
  if (next !== undefined) film.seek(next);
  else if (way === -1) film.seek(0);
};

export const changeSpeed = (film: FlightReplay, way: 1 | -1): void => {
  const place = SPEEDS.indexOf(useFlightReplay.getState().speed) + way;
  const speed = SPEEDS[place];

  if (speed !== undefined) film.setSpeed(speed);
};

/** From full speed down to the slowest, and then the fast ones: for a single key. */
const SPEEDS_ROUND = [
  ...SPEEDS.filter((speed) => speed <= 1).toReversed(),
  ...SPEEDS.filter((speed) => speed > 1),
];

export const nextSpeed = (film: FlightReplay): void => {
  const place = SPEEDS_ROUND.indexOf(useFlightReplay.getState().speed);

  film.setSpeed(SPEEDS_ROUND[(place + 1) % SPEEDS_ROUND.length]!);
};

/** Films by the next camera, and after the last one by the director's choice. */
export const nextShot = (film: FlightReplay): void => {
  const shown = SHOTS.indexOf(useFlightReplay.getState().shot);

  film.film(SHOTS[(shown + 1) % SHOTS.length]!);
};

/** Has what is shown just now repeat, or go on again. */
export const toggleSection = (film: FlightReplay): void => {
  const { section } = useFlightReplay.getState();
  const { seconds, endSeconds } = film;

  film.repeat(
    section
      ? null
      : {
          fromSeconds: Math.max(
            Math.min(seconds, endSeconds) - SECTION_BEFORE_SECONDS,
            0,
          ),
          untilSeconds: Math.min(seconds + SECTION_AFTER_SECONDS, endSeconds),
        },
  );
};

/** Moves an end of the part that repeats, and never past the other one. */
export const markSection = (
  film: FlightReplay,
  end: keyof Section,
  seconds: number,
): void => {
  const { endSeconds } = film;
  const { section } = useFlightReplay.getState();
  const { fromSeconds, untilSeconds } = section ?? {
    fromSeconds: 0,
    untilSeconds: endSeconds,
  };
  const wanted = Math.min(Math.max(seconds, 0), endSeconds);

  film.repeat(
    end === "fromSeconds"
      ? {
          fromSeconds: Math.min(
            wanted,
            untilSeconds - SHORTEST_SECTION_SECONDS,
          ),
          untilSeconds,
        }
      : {
          fromSeconds,
          untilSeconds: Math.max(
            wanted,
            fromSeconds + SHORTEST_SECTION_SECONDS,
          ),
        },
  );
};
