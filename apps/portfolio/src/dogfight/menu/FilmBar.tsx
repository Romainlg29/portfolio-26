import { type ChangeEvent, type FC, useCallback } from "react";
import type { FlightReplay } from "../replay/FlightReplay";
import { type OpenFlight, useFlightReplay } from "../replay/useFlightReplay";
import { describeLength } from "./flightWords";

const STEP_SECONDS = 0.1;

const strokesAt = (shares: readonly number[]): string =>
  shares.map((share) => `M${share.toFixed(4)} 0V1`).join("");

/** When missiles left, and when somebody was hit. */
const Marks: FC<Pick<OpenFlight, "marks">> = ({ marks }) => (
  <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
    <path className="launches" d={strokesAt(marks.launches)} />
    <path className="hits" d={strokesAt(marks.hits)} />
  </svg>
);

/** Where the flight is, and how to go elsewhere in it. */
export const FilmBar: FC<{ film: FlightReplay; flight: OpenFlight }> = ({
  film,
  flight: { endSeconds, marks },
}) => {
  const seconds = useFlightReplay((state) => state.seconds);
  const seek = useCallback(
    ({ target }: ChangeEvent<HTMLInputElement>) =>
      film.seek(target.valueAsNumber),
    [film],
  );
  const now = describeLength(seconds);
  const end = describeLength(endSeconds);

  return (
    <div className="film-bar">
      <span>{now}</span>
      <div>
        <Marks marks={marks} />
        <input
          type="range"
          aria-label="Moment of the flight"
          aria-valuetext={`${now} of ${end}`}
          min={0}
          max={endSeconds}
          step={STEP_SECONDS}
          value={seconds}
          onChange={seek}
        />
      </div>
      <span>{end}</span>
    </div>
  );
};
