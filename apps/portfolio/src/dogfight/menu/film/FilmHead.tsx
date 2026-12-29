import { type FC, useCallback } from "react";
import type { FlightReplay } from "../../replay/FlightReplay";
import { FilmKey } from "./FilmKey";
import { toggleSheet, useFilmPanel } from "./useFilmPanel";

const toggleCameras = (): void => toggleSheet("cameras");
const toggleView = (): void => toggleSheet("view");

/** The way out, from where it is seen, and all else behind one key. */
export const FilmHead: FC<{ film: FlightReplay }> = ({ film }) => {
  const sheet = useFilmPanel((state) => state.sheet);
  const close = useCallback(() => film.close(), [film]);

  return (
    <header className="film-head">
      <div className="film-glass">
        <FilmKey icon="close" title="Close the replay" onPress={close} />
      </div>
      <div className="film-glass">
        <FilmKey
          icon="camera"
          title="Camera"
          shortcut="C for the next"
          isOpen={sheet === "cameras"}
          onPress={toggleCameras}
        />
        <FilmKey
          icon="more"
          title="More"
          shortcut="V"
          isOpen={sheet === "view"}
          onPress={toggleView}
        />
      </div>
    </header>
  );
};
