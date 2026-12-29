import { type FC, useCallback, useEffect, useRef } from "react";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { FilmIcon } from "./FilmIcon";
import { FilmKey } from "./FilmKey";
import { goToMoment } from "./moments";

type FilmProps = { film: FlightReplay };

/** It has the focus at first, for the space bar to press it. */
const PlayKey: FC<FilmProps> = ({ film }) => {
  const isPlaying = useFlightReplay((state) => state.isPlaying);
  const key = useRef<HTMLButtonElement>(null);
  const toggle = useCallback(() => film.togglePlay(), [film]);

  useEffect(() => key.current?.focus({ preventScroll: true }), []);

  return (
    <button
      ref={key}
      type="button"
      className="film-key"
      data-main
      aria-label={isPlaying ? "Pause" : "Play"}
      title={isPlaying ? "Pause (space)" : "Play (space)"}
      onClick={toggle}
    >
      <FilmIcon name={isPlaying ? "pause" : "play"} />
    </button>
  );
};

/** Plays the flight, and goes from one event to the other. */
export const FilmTransport: FC<FilmProps> = ({ film }) => {
  const goBack = useCallback(() => goToMoment(film, -1), [film]);
  const goOn = useCallback(() => goToMoment(film, 1), [film]);

  return (
    <div role="group" aria-label="Play" className="film-transport">
      <FilmKey
        icon="previous"
        title="Previous event"
        shortcut="shift ←"
        onPress={goBack}
      />
      <PlayKey film={film} />
      <FilmKey
        icon="next"
        title="Next event"
        shortcut="shift →"
        onPress={goOn}
      />
    </div>
  );
};
