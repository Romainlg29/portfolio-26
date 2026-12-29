import { type FC, useCallback, useState } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import { filmClip } from "../../clips/filmClip";
import { canFilm } from "../../clips/useClip";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { describeFlight } from "../flightWords";
import { FilmKey } from "./FilmKey";
import { keepPhoto } from "./keepPhoto";
import { toggleBare, toggleSheet, useFilmPanel } from "./useFilmPanel";

type HeadProps = { film: FlightReplay; clips: ClipStudio };

/** Makes a video of the part that is marked, or of the kill near by. */
const ClipKey: FC<Pick<HeadProps, "clips">> = ({ clips }) => {
  const hasSection = useFlightReplay((state) => state.section !== null);
  const film = useCallback(() => void filmClip(clips), [clips]);

  return (
    <FilmKey
      icon="clip"
      title={
        hasSection
          ? "Make a video of the part that repeats"
          : "Make a video of this moment"
      }
      onPress={film}
    >
      Clip
    </FilmKey>
  );
};

const PhotoKey: FC<Pick<HeadProps, "clips">> = ({ clips }) => {
  const [hasFailed, setHasFailed] = useState(false);
  const take = useCallback(() => {
    keepPhoto(clips).then(setHasFailed, () => setHasFailed(true));
  }, [clips]);

  return (
    <FilmKey
      icon="photo"
      title="Save a picture of this moment"
      shortcut="P"
      onPress={take}
    >
      {hasFailed ? "No photo" : "Photo"}
    </FilmKey>
  );
};

const toggleView = (): void => toggleSheet("view");
const toggleKeys = (): void => toggleSheet("keys");

/** What flight it is, and what can be done with all of it. */
export const FilmHead: FC<HeadProps> = ({ film, clips }) => {
  const opponent = useFlightReplay((state) => state.flight?.opponent ?? "");
  const pilot = useFlightReplay((state) => state.flight?.pilot);
  const sheet = useFilmPanel((state) => state.sheet);
  const close = useCallback(() => film.close(), [film]);

  return (
    <header className="film-head">
      <FilmKey icon="close" title="Close the replay" onPress={close} />
      <h1>{describeFlight(opponent, pilot)}</h1>
      <div>
        {canFilm() && <ClipKey clips={clips} />}
        <PhotoKey clips={clips} />
        <FilmKey
          icon="view"
          title="What is shown, and how"
          shortcut="V"
          isChosen={sheet === "view"}
          onPress={toggleView}
        >
          View
        </FilmKey>
        <span className="film-only-mouse">
          <FilmKey
            icon="keys"
            title="Keyboard shortcuts"
            shortcut="?"
            isChosen={sheet === "keys"}
            onPress={toggleKeys}
          />
        </span>
        <FilmKey
          icon="hide"
          title="Hide all but the picture"
          shortcut="H"
          onPress={toggleBare}
        />
      </div>
    </header>
  );
};
