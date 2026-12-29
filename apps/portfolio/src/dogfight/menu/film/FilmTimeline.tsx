import {
  type ChangeEvent,
  type FC,
  type PointerEvent,
  useCallback,
  useMemo,
  useRef,
} from "react";
import type { FlightReplay, Overlay } from "../../replay/FlightReplay";
import { showNextGraph, useFilmOptions } from "../../replay/useFilmOptions";
import { type OpenFlight, useFlightReplay } from "../../replay/useFlightReplay";
import { describeLength } from "../flightWords";
import { keepFocus } from "../keepFocus";
import { FilmGraph } from "./FilmGraph";
import { FilmMoments } from "./FilmMoments";
import { FilmSection } from "./FilmSection";
import { GRAPH_WORDS } from "./filmWords";
import { useOverlay } from "./useOverlay";

const STEP_SECONDS = 0.05;

type TimelineProps = { film: FlightReplay; flight: OpenFlight };

const GraphKey: FC = () => {
  const graph = useFilmOptions((state) => state.graph);

  return (
    <button
      type="button"
      className="film-graph-key"
      title="Show another graph"
      onMouseDown={keepFocus}
      onClick={showNextGraph}
    >
      {GRAPH_WORDS[graph]}
    </button>
  );
};

const Clock: FC<Pick<TimelineProps, "film">> = ({ film }) => {
  const seconds = useFlightReplay((state) => state.seconds);

  return (
    <p className="film-clock">
      <b>{describeLength(seconds)}</b> / {describeLength(film.endSeconds)}
    </p>
  );
};

/** Goes along with each frame, and not only as often as the time is told. */
const Playhead: FC<{ film: FlightReplay }> = ({ film }) => {
  const head = useRef<HTMLElement>(null);
  const overlay = useMemo<Overlay>(
    () => ({
      show: (_camera, { seconds, endSeconds }) => {
        const share = Math.min(seconds / endSeconds, 1);

        head.current?.style.setProperty("left", `${share * 100}%`);
      },
    }),
    [],
  );

  useOverlay(film, overlay);

  return <i ref={head} className="film-playhead" />;
};

const Bar: FC<TimelineProps> = ({ film, flight: { endSeconds } }) => {
  const seconds = useFlightReplay((state) => state.seconds);
  const seek = useCallback(
    ({ target }: ChangeEvent<HTMLInputElement>) =>
      film.seek(target.valueAsNumber),
    [film],
  );

  return (
    <input
      type="range"
      aria-label="Moment of the flight"
      aria-valuetext={`${describeLength(seconds)} of ${describeLength(endSeconds)}`}
      min={0}
      max={endSeconds}
      step={STEP_SECONDS}
      value={seconds}
      onChange={seek}
    />
  );
};

/** Where the flight is, all that happened in it, and how to go there. */
export const FilmTimeline: FC<TimelineProps> = ({ film, flight }) => {
  const hint = useRef<HTMLSpanElement>(null);
  const { endSeconds } = flight;
  /** Says what time it is under the pointer */
  const point = useCallback(
    ({ currentTarget, clientX }: PointerEvent<HTMLElement>) => {
      const { left, width } = currentTarget.getBoundingClientRect();
      const share = Math.min(Math.max((clientX - left) / width, 0), 1);

      if (!hint.current) return;

      hint.current.style.left = `${share * 100}%`;
      hint.current.textContent = describeLength(share * endSeconds);
    },
    [endSeconds],
  );

  return (
    <div className="film-timeline">
      <div className="film-timeline-head">
        <GraphKey />
        <Clock film={film} />
      </div>
      <div className="film-track" onPointerMove={point}>
        <FilmGraph film={film} flight={flight} />
        <Bar film={film} flight={flight} />
        <FilmMoments film={film} flight={flight} />
        <FilmSection film={film} />
        <Playhead film={film} />
        <span ref={hint} className="film-hint" aria-hidden />
      </div>
    </div>
  );
};
