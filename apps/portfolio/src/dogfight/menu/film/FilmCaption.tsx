import type { FC } from "react";
import type { FlightMoment } from "../../replay/flightMoments";
import { type OpenFlight, useFlightReplay } from "../../replay/useFlightReplay";
import { teamOf, tellMoment } from "./filmWords";

const STAYS_SECONDS = 3;
/** What matters more is not talked over by flares. */
const isTold = (
  { type, seconds: at }: FlightMoment,
  seconds: number,
): boolean =>
  type !== "decoys" && at <= seconds && seconds - at < STAYS_SECONDS;

/** Says what has just happened. */
export const FilmCaption: FC<{ flight: OpenFlight }> = ({
  flight: { moments, jets },
}) => {
  const moment = useFlightReplay(({ seconds }) =>
    moments.findLast((one) => isTold(one, seconds)),
  );

  return (
    <p className="film-caption" role="status">
      {moment && (
        <span key={moment.seconds} data-team={teamOf(moment, jets)}>
          {tellMoment(moment, jets)}
        </span>
      )}
    </p>
  );
};
