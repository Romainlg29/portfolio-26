import { type FC, memo, useCallback, useMemo } from "react";
import type { FlightReplay } from "../../replay/FlightReplay";
import { type FlightMoment, isLandmark } from "../../replay/flightMoments";
import type { OpenFlight } from "../../replay/useFlightReplay";
import { describeLength } from "../flightWords";
import { keepFocus } from "../keepFocus";
import { FilmIcon } from "./FilmIcon";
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
    >
      <FilmIcon name={type} />
    </button>
  );
};

/** All that happened, over the bar where it happened. */
export const FilmMoments = memo<MomentsProps>(({ film, flight }) => {
  const { moments, endSeconds } = flight;
  const flares = useMemo(
    () =>
      moments
        .filter((moment) => !isLandmark(moment))
        .map(({ seconds }) => `M${(seconds / endSeconds).toFixed(4)} 0V1`)
        .join(""),
    [moments, endSeconds],
  );

  return (
    <>
      <svg
        className="film-flares"
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        aria-hidden
      >
        <path d={flares} />
      </svg>
      {moments
        .filter((moment) => isLandmark(moment))
        .map((moment) => (
          <Landmark
            key={`${moment.type}-${moment.seconds}-${moment.missile}-${moment.on}`}
            film={film}
            flight={flight}
            moment={moment}
          />
        ))}
    </>
  );
});

FilmMoments.displayName = "FilmMoments";
