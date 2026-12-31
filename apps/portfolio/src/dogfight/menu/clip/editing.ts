import {
  type ClipEdit,
  type ClipView,
  type Motion,
  mostSecondsOf,
  trimmed,
  withView,
} from "../../clips/clipEdit";
import type { ClipStudio } from "../../clips/ClipStudio";
import { useClip } from "../../clips/useClip";
import { chooseStyle } from "../../clips/useClipStyle";
import type { Span } from "../../replay/slowMotion";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFlightReplay } from "../../replay/useFlightReplay";

/** What each part of the editor has to do with. */
export type EditProps = {
  film: FlightReplay;
  clips: ClipStudio;
  edit: ClipEdit;
};

/** How much of the flight is on the strip, by the length of the clip. */
const STRIP_TIMES = 2;
const LEAST_STRIP_SECONDS = 14;
/** The last moment is no longer one of the clip. */
const BEFORE_END_SECONDS = 1 / 30;

/** The part of the flight that the clip is cut out of, on its strip. */
export const stripOf = (
  { fromSeconds, untilSeconds }: ClipEdit,
  lastSeconds: number,
): Span => {
  const wanted = (untilSeconds - fromSeconds) * STRIP_TIMES;
  const seconds = Math.min(Math.max(wanted, LEAST_STRIP_SECONDS), lastSeconds);
  const start = (fromSeconds + untilSeconds - seconds) / 2;
  const from = Math.min(Math.max(start, 0), lastSeconds - seconds);

  return { from, until: from + seconds };
};

/** Goes to a moment of the clip, and waits there. */
export const showMoment = (film: FlightReplay, seconds: number): void => {
  const { edit } = useClip.getState();

  if (!edit) return;

  const { fromSeconds, untilSeconds } = edit;

  useFlightReplay.setState({ isPlaying: false });
  film.seek(
    Math.min(Math.max(seconds, fromSeconds), untilSeconds - BEFORE_END_SECONDS),
  );
};

/** Shows the clip on from where it is, or waits. */
export const togglePlay = (film: FlightReplay): void => {
  const { edit } = useClip.getState();
  const { isPlaying } = useFlightReplay.getState();

  if (!edit) return;

  const isInside =
    film.seconds >= edit.fromSeconds &&
    film.seconds < Math.min(edit.untilSeconds, film.endSeconds) - 0.1;

  if (!isPlaying && !isInside) film.seek(edit.fromSeconds);
  useFlightReplay.setState({ isPlaying: !isPlaying });
};

/** Shows it from its start, as it is by now. */
export const playAnew = (film: FlightReplay): void => {
  film.seek(useClip.getState().edit?.fromSeconds ?? 0);
  useFlightReplay.setState({ isPlaying: true });
};

/** Has the part that is seen just now be seen from elsewhere. */
export const changeView = (
  { film, clips }: Pick<EditProps, "film" | "clips">,
  view: Partial<ClipView>,
): void => {
  const { edit } = useClip.getState();

  if (edit) clips.change(withView(edit, film.seconds, view));
};

/** A slower clip is a longer one, which can be too long by that. */
export const changeMotion = (
  { film, clips, edit }: EditProps,
  motion: Motion,
): void => {
  const { lastSeconds } = film;
  const most = edit.fromSeconds + mostSecondsOf(motion);

  chooseStyle({ motion });
  if (edit.untilSeconds > most) {
    clips.change(trimmed(edit, "untilSeconds", most, { lastSeconds, motion }));
  }
};
