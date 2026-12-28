import { type FC, useEffect, useRef } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFilmOptions } from "../../replay/useFilmOptions";
import type { OpenFlight } from "../../replay/useFlightReplay";
import { FilmCameras } from "./FilmCameras";
import { FilmCaption } from "./FilmCaption";
import { FilmHead } from "./FilmHead";
import { FilmJets } from "./FilmJets";
import { FilmKeysSheet } from "./FilmKeysSheet";
import { FilmMapCard } from "./FilmMapCard";
import { FilmStage } from "./FilmStage";
import { FilmTimeline } from "./FilmTimeline";
import { FilmTransport } from "./FilmTransport";
import { FilmView } from "./FilmView";
import { FilmWayOut } from "./FilmWayOut";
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

/** The controls of a whole flight that is shown again, over its picture. */
export const FilmPlayer: FC<PlayerProps> = ({ film, clips, flight }) => {
  const isAlone = useFilmPanel(isPutAway);
  const isBare = useFilmPanel((state) => state.isBare);
  const sheet = useFilmPanel((state) => state.sheet);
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
        data-bare={isBare || undefined}
        aria-label="Replay of a flight"
      >
        <FilmHead film={film} clips={clips} />
        {isAlone && <FilmWayOut film={film} />}
        <FilmJets film={film} flight={flight} />
        {hasMap && <FilmMapCard film={film} flight={flight} />}
        <FilmCaption flight={flight} />
        {sheet === "view" && <FilmView />}
        {sheet === "keys" && <FilmKeysSheet />}
        <section ref={dock} className="film-dock" aria-label="Controls">
          <FilmTimeline film={film} flight={flight} />
          <div className="film-controls">
            <FilmTransport film={film} />
            <FilmCameras film={film} />
          </div>
        </section>
      </main>
    </>
  );
};
