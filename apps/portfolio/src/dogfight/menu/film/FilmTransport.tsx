import { type FC, useCallback, useEffect, useRef } from "react";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { FilmIcon } from "./FilmIcon";
import { FilmKey } from "./FilmKey";
import { changeSpeed, goToMoment, nextSpeed, toggleSection } from "./moments";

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

const SpeedKeys: FC<FilmProps> = ({ film }) => {
  const speed = useFlightReplay((state) => state.speed);
  const slower = useCallback(() => changeSpeed(film, -1), [film]);
  const faster = useCallback(() => changeSpeed(film, 1), [film]);
  const reset = useCallback(() => film.setSpeed(1), [film]);

  return (
    <div role="group" aria-label="Speed" className="film-speed">
      <FilmKey title="Slower" shortcut="↓" onPress={slower}>
        −
      </FilmKey>
      <FilmKey title="Back to 1x" isChosen={speed !== 1} onPress={reset}>
        {speed}x
      </FilmKey>
      <FilmKey title="Faster" shortcut="↑" onPress={faster}>
        +
      </FilmKey>
    </div>
  );
};

/** All speeds behind one key, where there is no room for three. */
const SpeedKey: FC<FilmProps> = ({ film }) => {
  const speed = useFlightReplay((state) => state.speed);
  const change = useCallback(() => nextSpeed(film), [film]);

  return (
    <div className="film-speed-one">
      <FilmKey
        title={`Speed: ${speed}x. Change it`}
        isChosen={speed !== 1}
        onPress={change}
      >
        {speed}x
      </FilmKey>
    </div>
  );
};

/** Plays the flight, and goes on or back in it. */
export const FilmTransport: FC<FilmProps> = ({ film }) => {
  const isRepeated = useFlightReplay((state) => state.section !== null);
  const goBack = useCallback(() => goToMoment(film, -1), [film]);
  const goOn = useCallback(() => goToMoment(film, 1), [film]);
  const stepBack = useCallback(() => film.step(-1), [film]);
  const stepOn = useCallback(() => film.step(1), [film]);
  const repeat = useCallback(() => toggleSection(film), [film]);

  return (
    <div className="film-transport">
      <SpeedKey film={film} />
      <div role="group" aria-label="Play" className="film-play">
        <FilmKey
          icon="previous"
          title="Previous event"
          shortcut="shift ←"
          onPress={goBack}
        />
        <FilmKey
          icon="frameBack"
          title="One frame back"
          shortcut=","
          onPress={stepBack}
        />
        <PlayKey film={film} />
        <FilmKey
          icon="frameOn"
          title="One frame on"
          shortcut="."
          onPress={stepOn}
        />
        <FilmKey
          icon="next"
          title="Next event"
          shortcut="shift →"
          onPress={goOn}
        />
      </div>
      <SpeedKeys film={film} />
      <FilmKey
        icon="loop"
        title="Repeat a part of it"
        shortcut="L"
        isChosen={isRepeated}
        onPress={repeat}
      />
    </div>
  );
};
