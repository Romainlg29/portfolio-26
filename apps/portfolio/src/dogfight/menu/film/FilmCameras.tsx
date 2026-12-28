import { type FC, useCallback, useEffect, useRef } from "react";
import type { FlightReplay } from "../../replay/FlightReplay";
import {
  type Shot,
  SHOTS,
  useFlightReplay,
} from "../../replay/useFlightReplay";
import { FilmKey } from "./FilmKey";
import { SHOT_WORDS } from "./filmWords";

type FilmProps = { film: FlightReplay };

const CameraKey: FC<FilmProps & { shot: Shot }> = ({ film, shot }) => {
  const isChosen = useFlightReplay((state) => state.shot === shot);
  /** What the director has chosen just now */
  const isOn = useFlightReplay(
    (state) => state.shot === "auto" && state.angle === shot,
  );
  const item = useRef<HTMLLIElement>(null);
  const choose = useCallback(() => film.film(shot), [film, shot]);
  const { name, title } = SHOT_WORDS[shot];

  // On a phone they are in a row that is wider than the screen
  useEffect(() => {
    if (isChosen) {
      item.current?.scrollIntoView({ block: "nearest", inline: "center" });
    }
  }, [isChosen]);

  return (
    <li ref={item} data-on={isOn || undefined}>
      <FilmKey title={title} isChosen={isChosen} onPress={choose}>
        {name}
      </FilmKey>
    </li>
  );
};

/** From where the flight is seen. */
export const FilmCameras: FC<FilmProps> = ({ film }) => (
  <ul className="film-cameras" aria-label="Camera">
    {SHOTS.map((shot) => (
      <CameraKey key={shot} film={film} shot={shot} />
    ))}
  </ul>
);
