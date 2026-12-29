import { type FC, useCallback, useState } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import { filmClip } from "../../clips/filmClip";
import { canFilm } from "../../clips/useClip";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { FilmKey } from "./FilmKey";
import { keepPhoto } from "./keepPhoto";
import { toggleSection } from "./moments";
import { closeSheet, toggleBare } from "./useFilmPanel";

type FilmProps = { film: FlightReplay };
type ClipsProps = { clips: ClipStudio };

/** Makes a video of the part that is marked, or of the kill near by. */
const ClipKey: FC<ClipsProps> = ({ clips }) => {
  const make = useCallback(() => {
    closeSheet();
    void filmClip(clips);
  }, [clips]);

  return (
    <FilmKey icon="clip" title="Make a video of this moment" onPress={make}>
      Video
    </FilmKey>
  );
};

const PhotoKey: FC<ClipsProps> = ({ clips }) => {
  const [hasFailed, setHasFailed] = useState(false);
  const take = useCallback(() => {
    keepPhoto(clips).then(setHasFailed, () => setHasFailed(true));
  }, [clips]);

  return (
    <FilmKey icon="photo" title="Save a picture of this moment" onPress={take}>
      {hasFailed ? "No photo" : "Photo"}
    </FilmKey>
  );
};

const RepeatKey: FC<FilmProps> = ({ film }) => {
  const isRepeated = useFlightReplay((state) => state.section !== null);
  const repeat = useCallback(() => {
    toggleSection(film);
    // Its ends are to be pulled on the bar
    closeSheet();
  }, [film]);

  return (
    <FilmKey
      icon="loop"
      title="Repeat a part of it"
      isChosen={isRepeated}
      onPress={repeat}
    >
      Repeat
    </FilmKey>
  );
};

/** What can be made of the flight, each a picture with its word. */
export const FilmActs: FC<FilmProps & ClipsProps> = ({ film, clips }) => (
  <div className="film-acts">
    {canFilm() && <ClipKey clips={clips} />}
    <PhotoKey clips={clips} />
    <RepeatKey film={film} />
    <FilmKey icon="hide" title="Hide all but the picture" onPress={toggleBare}>
      Hide
    </FilmKey>
  </div>
);
