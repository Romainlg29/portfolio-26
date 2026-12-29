import { type FC, useCallback } from "react";
import { Picker } from "@/shell/Picker";
import type { FlightReplay } from "../../replay/FlightReplay";
import {
  type Shot,
  SHOTS,
  useFlightReplay,
} from "../../replay/useFlightReplay";
import { FilmChoice } from "./FilmChoice";
import { SHOT_WORDS } from "./filmWords";
import { closeSheet, useFilmPanel } from "./useFilmPanel";

type FilmProps = { film: FlightReplay };

const CameraChoice: FC<FilmProps & { shot: Shot }> = ({ film, shot }) => {
  const isChosen = useFlightReplay((state) => state.shot === shot);
  const choose = useCallback(() => {
    film.film(shot);
    closeSheet();
  }, [film, shot]);
  const { name, title } = SHOT_WORDS[shot];

  return (
    <li>
      <FilmChoice
        name={name}
        says={title}
        isChosen={isChosen}
        onChoose={choose}
      />
    </li>
  );
};

/** From where the flight is seen. */
export const FilmCameras: FC<FilmProps> = ({ film }) => {
  const isOpen = useFilmPanel((state) => state.sheet === "cameras");

  return (
    <Picker
      className="film-sheet"
      isOpen={isOpen}
      title="Camera"
      onClose={closeSheet}
    >
      <ul className="film-list">
        {SHOTS.map((shot) => (
          <CameraChoice key={shot} film={film} shot={shot} />
        ))}
      </ul>
    </Picker>
  );
};
