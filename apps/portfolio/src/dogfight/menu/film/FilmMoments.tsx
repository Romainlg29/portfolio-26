import { type FC, memo, useCallback, useMemo } from "react";
import type { FlightReplay } from "../../replay/FlightReplay";
import { type FlightMoment, isLandmark } from "../../replay/flightMoments";
import type { OpenFlight } from "../../replay/useFlightReplay";
import { describeLength } from "../flightWords";
import { keepFocus } from "../keepFocus";
import { LEAD_SECONDS } from "./moments";
import { teamOf, tellMoment } from "./filmWords";

type MomentsProps = { film: FlightReplay; flight: OpenFlight };

const Landmark: FC<MomentsProps & { moment: FlightMoment }> = ({
  film,
  flight: { jets, endSeconds },
  moment,
}) => {
  const { type, seconds } = moment;
  const go = useCallback(
    () => film.seek(seconds - LEAD_SECONDS),
    [film, seconds],
  );
  const place = useMemo(
    () => ({ left: `${(seconds / endSeconds) * 100}%` }),
    [seconds, endSeconds],
  );
  const says = `${describeLength(seconds)} ${tellMoment(moment, jets)}`;

  return (
    <button
      type="button"
      className="film-moment"
      data-team={teamOf(moment, jets)}
      data-type={type}
      style={place}
      title={says}
      aria-label={says}
      tabIndex={-1}
      onMouseDown={keepFocus}
      onClick={go}
    />
  );
};

/** All that mattered, each a dot on the bar where it happened. */
export const FilmMoments = memo<MomentsProps>(({ film, flight }) =>
  flight.moments
    .filter((moment) => isLandmark(moment))
    .map((moment) => (
      <Landmark
        key={`${moment.type}-${moment.seconds}-${moment.missile}-${moment.on}`}
        film={film}
        flight={flight}
        moment={moment}
      />
    )),
);

FilmMoments.displayName = "FilmMoments";
