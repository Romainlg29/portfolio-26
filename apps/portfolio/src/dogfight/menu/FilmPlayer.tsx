import { type FC, type ReactNode, useCallback, useEffect, useRef } from "react";
import type { FlightReplay } from "../replay/FlightReplay";
import {
  type OpenFlight,
  SPEEDS,
  type Speed,
  useFlightReplay,
} from "../replay/useFlightReplay";
import { describeOpponent } from "./flightWords";
import { FilmBar } from "./FilmBar";
import { useFilmKeys } from "./useFilmKeys";

type FilmProps = { film: FlightReplay };

type ChoiceProps = {
  isChosen: boolean;
  onChoose: () => void;
  children: ReactNode;
};

const Choice: FC<ChoiceProps> = ({ isChosen, onChoose, children }) => (
  <button
    type="button"
    className="key"
    aria-pressed={isChosen}
    onClick={onChoose}
  >
    {children}
  </button>
);

const SpeedKey: FC<FilmProps & { speed: Speed }> = ({ film, speed }) => {
  const isChosen = useFlightReplay((state) => state.speed === speed);
  const choose = useCallback(() => film.setSpeed(speed), [film, speed]);

  return (
    <Choice isChosen={isChosen} onChoose={choose}>
      {speed}x
    </Choice>
  );
};

/** Whose jet is followed. Alone, there is nothing to choose. */
const FollowKeys: FC<FilmProps & Pick<OpenFlight, "opponent">> = ({
  film,
  opponent,
}) => {
  const followed = useFlightReplay((state) => state.followed);
  const followOwn = useCallback(() => film.follow("own"), [film]);
  const followFoe = useCallback(() => film.follow("foe"), [film]);

  return (
    <div role="group" aria-label="Jet to follow">
      <Choice isChosen={followed === "own"} onChoose={followOwn}>
        You
      </Choice>
      <Choice isChosen={followed === "foe"} onChoose={followFoe}>
        {opponent}
      </Choice>
    </div>
  );
};

const CameraKeys: FC<FilmProps> = ({ film }) => {
  const shot = useFlightReplay((state) => state.shot);
  const chase = useCallback(() => film.film("chase"), [film]);
  const watch = useCallback(() => film.film("cinematic"), [film]);

  return (
    <div role="group" aria-label="Camera">
      <Choice isChosen={shot === "chase"} onChoose={chase}>
        Behind
      </Choice>
      <Choice isChosen={shot === "cinematic"} onChoose={watch}>
        Cinema
      </Choice>
    </div>
  );
};

/** Has the jets flown over the controls, and not behind them. */
const useRoom = (film: FlightReplay) => {
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!panel.current) return;

    const { current } = panel;
    const observer = new ResizeObserver(() => {
      film.coveredPixels = current.offsetHeight;
    });

    observer.observe(current);

    return () => observer.disconnect();
  }, [film]);

  return panel;
};

/** The controls of a whole flight that is shown again, under its picture. */
export const FilmPlayer: FC<FilmProps & { flight: OpenFlight }> = ({
  film,
  flight,
}) => {
  const { opponent, hasFoe } = flight;
  const isPlaying = useFlightReplay((state) => state.isPlaying);
  const toggle = useCallback(() => film.togglePlay(), [film]);
  const close = useCallback(() => film.close(), [film]);
  const playKey = useRef<HTMLButtonElement>(null);
  const panel = useRoom(film);

  useFilmKeys(film);
  useEffect(() => playKey.current?.focus({ preventScroll: true }), []);

  return (
    <main ref={panel} className="film" aria-label="Replay of a flight">
      <h1>{describeOpponent(opponent)}</h1>
      <FilmBar film={film} flight={flight} />
      <div className="film-keys">
        <button
          ref={playKey}
          type="button"
          className="key main"
          onClick={toggle}
        >
          {isPlaying ? "Pause" : "Play"}
        </button>
        <div role="group" aria-label="Speed">
          {SPEEDS.map((speed) => (
            <SpeedKey key={speed} film={film} speed={speed} />
          ))}
        </div>
        {hasFoe && <FollowKeys film={film} opponent={opponent} />}
        <CameraKeys film={film} />
        <button type="button" className="key film-close" onClick={close}>
          Close
        </button>
      </div>
    </main>
  );
};
