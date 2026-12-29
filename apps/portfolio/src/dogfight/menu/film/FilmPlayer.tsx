import { type FC, useEffect, useRef } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFilmOptions } from "../../replay/useFilmOptions";
import type { OpenFlight } from "../../replay/useFlightReplay";
import { FilmCameras } from "./FilmCameras";
import { FilmCaption } from "./FilmCaption";
import { FilmHead } from "./FilmHead";
import { FilmFollowed } from "./FilmFollowed";
import { FilmKeysSheet } from "./FilmKeysSheet";
import { FilmMapCard } from "./FilmMapCard";
import { FilmStage } from "./FilmStage";
import { FilmTimeline } from "./FilmTimeline";
import { FilmTitle } from "./FilmTitle";
import { FilmTransport } from "./FilmTransport";
import { FilmView } from "./FilmView";
import { useFilmKeys } from "./useFilmKeys";
import { isPutAway, resetPanel, useFilmPanel } from "./useFilmPanel";
import { useIdle } from "./useIdle";

type PlayerProps = {
  film: FlightReplay;
  clips: ClipStudio;
  flight: OpenFlight;
};

/** Has the jets flown over the controls, and not behind them. */
const useRoom = (film: FlightReplay, isAlone: boolean) => {
  const dock = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!dock.current) return;

    const { current } = dock;
    const observer = new ResizeObserver(() => {
      current.parentElement?.style.setProperty(
        "--dock",
        `${current.offsetHeight}px`,
      );
      film.coveredPixels = isAlone ? 0 : current.offsetHeight;
    });

    observer.observe(current);

    return () => observer.disconnect();
  }, [film, isAlone]);

  return dock;
};

/**
 * The controls of a whole flight that is shown again, over its picture. Only what is
 * always wanted is there, and the rest on sheets: the flight is what there is to see.
 */
export const FilmPlayer: FC<PlayerProps> = ({ film, clips, flight }) => {
  const isAlone = useFilmPanel(isPutAway);
  const hasMap = useFilmOptions((state) => state.hasMap);
  const dock = useRoom(film, isAlone);

  useFilmKeys(film, clips);
  useIdle();
  useEffect(() => resetPanel, []);

  return (
    <>
      <FilmStage film={film} />
      <main
        className="film"
        data-alone={isAlone || undefined}
        aria-label="Replay of a flight"
      >
        <FilmHead film={film} />
        {hasMap && <FilmMapCard film={film} flight={flight} />}
        <FilmCaption flight={flight} />
        <section ref={dock} className="film-dock" aria-label="Controls">
          <FilmTitle film={film} flight={flight} />
          <FilmTimeline film={film} flight={flight} />
          <FilmTransport film={film} />
        </section>
      </main>
      <FilmFollowed film={film} flight={flight} />
      <FilmCameras film={film} />
      <FilmView film={film} clips={clips} />
      <FilmKeysSheet />
    </>
  );
};
