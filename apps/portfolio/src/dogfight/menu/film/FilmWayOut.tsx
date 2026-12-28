import { type FC, useCallback } from "react";
import type { FlightReplay } from "../../replay/FlightReplay";
import { FilmKey } from "./FilmKey";
import { showControls } from "./useFilmPanel";

/**
 * What stays on a touch screen while the controls are away. Nothing else there
 * says that a tap brings them back, and there is no Escape.
 */
export const FilmWayOut: FC<{ film: FlightReplay }> = ({ film }) => {
  const close = useCallback(() => film.close(), [film]);

  return (
    <div className="film-way-out">
      <FilmKey icon="close" title="Close the replay" onPress={close} />
      <FilmKey icon="view" title="Show the controls" onPress={showControls}>
        Controls
      </FilmKey>
    </div>
  );
};
