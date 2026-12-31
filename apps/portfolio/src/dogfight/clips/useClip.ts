import { create } from "zustand";
import type { ClipEdit } from "./clipEdit";

type ClipState = {
  /** Null while there is nothing of a clip to be seen */
  stage: "editing" | "filming" | "ready" | "failed" | null;
  /** How much of it is filmed, up to 1 */
  share: number;
  file: File | null;
  edit: ClipEdit | null;
};

export const NO_CLIP: ClipState = {
  stage: null,
  share: 0,
  file: null,
  edit: null,
};

/** The clip that is being made, or was. */
export const useClip = create<ClipState>()(() => NO_CLIP);

export const isFilming = (): boolean => useClip.getState().stage === "filming";

/** Whether this browser can write a video at all. */
export const canFilm = (): boolean =>
  "VideoEncoder" in globalThis && "OfflineAudioContext" in globalThis;
