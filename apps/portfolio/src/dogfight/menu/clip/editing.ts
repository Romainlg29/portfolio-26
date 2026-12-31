import type { ClipEdit, ClipShot, ClipView } from "../../clips/clipEdit";
import {
  canRepeat,
  repeated,
  split,
  startOf,
  without,
  withPart,
} from "../../clips/clipEdit";
import type { ClipStudio } from "../../clips/ClipStudio";
import {
  addText,
  type ClipText,
  TITLE_ID,
  withoutText,
  withText,
} from "../../clips/clipTexts";
import { useClip } from "../../clips/useClip";
import { chooseStyle, likedLook } from "../../clips/useClipStyle";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { openPanel, select, useEditor } from "./useEditor";

/** What each part of the editor has to do with. */
export type EditProps = {
  film: FlightReplay;
  clips: ClipStudio;
  edit: ClipEdit;
};

/** These show no missile, but the jets. */
const OF_JETS: ReadonlySet<ClipShot> = new Set(["auto", "cinematic"]);

export const pause = (): void => useFlightReplay.setState({ isPlaying: false });

/** The view of a part once it is filmed by another camera. */
export const viewBy = (view: ClipView, shot: ClipShot): ClipView => ({
  shot,
  jet: view.jet,
  missile: OF_JETS.has(shot) ? null : view.missile,
  pose: null,
});

/** The view of it on a missile, which not every camera films. */
export const viewOf = (view: ClipView, missile: number): ClipView => ({
  ...view,
  missile,
  shot: OF_JETS.has(view.shot) ? "chase" : view.shot,
});

/** Changes the part that is seen just now. */
export const changePart = (
  clips: ClipStudio,
  changes: Parameters<typeof withPart>[2],
  gesture: string | null = null,
): void => {
  const { edit, place } = useClip.getState();

  if (edit) clips.change(withPart(edit, place, changes), gesture);
};

/** Cuts where the playhead is, and takes hold of what comes after. */
export const splitHere = (clips: ClipStudio, film: FlightReplay): void => {
  const { edit, place } = useClip.getState();

  if (!edit) return;

  const { seconds } = film;
  const next = split(edit, { place, seconds });

  if (next === edit) return;

  pause();
  clips.change(next);
  clips.preview.jump(place + 1, seconds);
  select({ type: "part" });
};

/** Shows the part once more, and asks for a camera for it. */
export const repeatPart = (clips: ClipStudio): void => {
  const { edit, place } = useClip.getState();

  if (!edit || !canRepeat(edit, place)) return;

  const next = repeated(edit, place);

  pause();
  clips.change(next);
  clips.preview.goTo(startOf(next, place + 1));
  select({ type: "part" });
  openPanel("camera");
};

/** Takes away what is selected: words, or else the part that is seen. */
export const removeSelected = (clips: ClipStudio): void => {
  const { edit, place } = useClip.getState();
  const { selected } = useEditor.getState();

  if (!edit) return;
  if (selected?.type === "text") {
    if (selected.id === TITLE_ID) chooseStyle({ hasTitle: false });
    clips.change(withoutText(edit, selected.id));
  } else {
    const next = without(edit, place);

    if (next === edit) return;

    clips.change(next);
    clips.preview.goTo(startOf(next, Math.min(place, next.parts.length - 1)));
  }
  select(null);
  openPanel(null);
};

/** Writes something new where the playhead is. */
export const writeHere = (clips: ClipStudio): void => {
  const { edit } = useClip.getState();

  if (!edit) return;

  // The title and the kills are below: this one has a place of its own
  const look = { ...likedLook(), y: 0.3 };
  const added = addText(edit, clips.preview.elapsed, look);

  pause();
  clips.change(added.edit);
  select({ type: "text", id: added.id });
  openPanel("words");
};

/** Changes words, and has the next clip be written alike. */
export const changeText = (
  clips: ClipStudio,
  id: number,
  changes: Partial<ClipText>,
  gesture: string | null = null,
): void => {
  const { edit } = useClip.getState();
  const { face, color, entrance } = changes;

  if (!edit) return;
  if (face) chooseStyle({ face });
  if (color) chooseStyle({ color });
  if (entrance) chooseStyle({ entrance });
  clips.change(withText(edit, id, changes), gesture);
};

/** Takes hold of words. Pressed once more, they are written in. */
export const selectText = (text: ClipText): void => {
  const { selected } = useEditor.getState();
  const isAgain = selected?.type === "text" && selected.id === text.id;

  pause();
  if (isAgain) {
    openPanel("words");

    return;
  }
  select({ type: "text", id: text.id });
};
