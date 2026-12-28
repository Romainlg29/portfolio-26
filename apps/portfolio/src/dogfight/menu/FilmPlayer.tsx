import { type FC, type ReactNode, useCallback, useEffect, useRef } from "react";
import type { ClipStudio } from "../clips/ClipStudio";
import { filmClip } from "../clips/filmClip";
import { canFilm } from "../clips/useClip";
import type { FlightReplay } from "../replay/FlightReplay";
import {
  type OpenFlight,
  SPEEDS,
  type Speed,
  useFlightReplay,
} from "../replay/useFlightReplay";
import { describeOpponent } from "./flightWords";
import { FilmBar } from "./FilmBar";
import { FilmStage } from "./FilmStage";
import { keepFocus } from "./keepFocus";
import { useFilmKeys } from "./useFilmKeys";

type FilmProps = { film: FlightReplay };

type ChoiceProps = {
  isChosen: boolean;
  onChoose: () => void;
  /** The key that does the same */
  shortcut?: string;
  /** What it does, where its word is not enough */
  title?: string;
  children: ReactNode;
};

const Choice: FC<ChoiceProps> = ({
  isChosen,
  onChoose,
  shortcut,
  title,
  children,
}) => (
  <button
    type="button"
    className="key"
    title={title}
    aria-keyshortcuts={shortcut}
    aria-pressed={isChosen}
    onMouseDown={keepFocus}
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

/** What is followed. Alone and without a missile, there is nothing to choose. */
const FollowKeys: FC<FilmProps & { flight: OpenFlight }> = ({
  film,
  flight: { opponent, jets, hasFoe, hasMissiles },
}) => {
  const followed = useFlightReplay((state) => state.followed);
  const followOwn = useCallback(() => film.follow("own"), [film]);
  const followFoe = useCallback(() => film.followNextJet(), [film]);
  const followMissile = useCallback(() => film.followNextMissile(), [film]);

  if (!hasFoe && !hasMissiles) return null;

  const isAmongMany = jets.length > 2;

  return (
    <div role="group" aria-label="What to follow">
      <Choice
        isChosen={followed === "own"}
        onChoose={followOwn}
        shortcut="1"
        title="Follow your jet (1)"
      >
        You
      </Choice>
      {hasFoe && (
        <Choice
          isChosen={followed !== "own" && followed !== "missile"}
          onChoose={followFoe}
          shortcut="2"
          title={
            isAmongMany
              ? "Follow the next of the others (2)"
              : `Follow ${opponent} (2)`
          }
        >
          {opponent}
        </Choice>
      )}
      {hasMissiles && (
        <Choice
          isChosen={followed === "missile"}
          onChoose={followMissile}
          shortcut="3"
          title="Follow a missile, or go to the next launch (3)"
        >
          Missile
        </Choice>
      )}
    </div>
  );
};

const CameraKeys: FC<FilmProps> = ({ film }) => {
  const shot = useFlightReplay((state) => state.shot);
  const chase = useCallback(() => film.film("chase"), [film]);
  const watch = useCallback(() => film.film("cinematic"), [film]);
  const orbit = useCallback(() => film.film("orbit"), [film]);

  return (
    <div role="group" aria-label="Camera">
      <Choice isChosen={shot === "chase"} onChoose={chase}>
        Behind
      </Choice>
      <Choice
        isChosen={shot === "orbit"}
        onChoose={orbit}
        title="Drag the picture to turn, scroll or pinch to zoom"
      >
        Orbit
      </Choice>
      <Choice isChosen={shot === "cinematic"} onChoose={watch}>
        Cinema
      </Choice>
    </div>
  );
};

/** Makes a video of the kill, or of what is shown just now. */
const ClipKey: FC<{ clips: ClipStudio }> = ({ clips }) => {
  const film = useCallback(() => void filmClip(clips), [clips]);

  return (
    <button
      type="button"
      className="key"
      title="Make a video of this moment"
      onClick={film}
    >
      Clip
    </button>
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
export const FilmPlayer: FC<
  FilmProps & { clips: ClipStudio; flight: OpenFlight }
> = ({ film, clips, flight }) => {
  const { opponent } = flight;
  const isPlaying = useFlightReplay((state) => state.isPlaying);
  const toggle = useCallback(() => film.togglePlay(), [film]);
  const close = useCallback(() => film.close(), [film]);
  const playKey = useRef<HTMLButtonElement>(null);
  const panel = useRoom(film);

  useFilmKeys(film);
  useEffect(() => playKey.current?.focus({ preventScroll: true }), []);

  return (
    <>
      <FilmStage film={film} jets={flight.jets} />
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
          <FollowKeys film={film} flight={flight} />
          <CameraKeys film={film} />
          {canFilm() && <ClipKey clips={clips} />}
          <button type="button" className="key film-close" onClick={close}>
            Close
          </button>
        </div>
      </main>
    </>
  );
};
