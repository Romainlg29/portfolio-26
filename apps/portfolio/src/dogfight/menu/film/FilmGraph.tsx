import { type FC, useMemo } from "react";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFilmOptions } from "../../replay/useFilmOptions";
import { type OpenFlight, useFlightReplay } from "../../replay/useFlightReplay";
import { graphOf } from "./graphOf";

/** How high, fast or near the jets were, behind the bar. */
export const FilmGraph: FC<{ film: FlightReplay; flight: OpenFlight }> = ({
  film,
  flight: { jets, endSeconds },
}) => {
  const graph = useFilmOptions((state) => state.graph);
  const isSurveyed = useFlightReplay((state) => state.isSurveyed);
  const lines = useMemo(
    () => (isSurveyed ? graphOf(film.tracks, jets, { graph, endSeconds }) : []),
    [film, jets, graph, endSeconds, isSurveyed],
  );

  return (
    <svg
      className="film-graph"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      aria-hidden
    >
      {lines.map(({ who, team, path }) => (
        <path key={who} data-team={team} d={path} />
      ))}
    </svg>
  );
};
