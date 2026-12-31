import { create } from "zustand";
import type { ClipEdit } from "./clipEdit";

type ClipState = {
  /** Null while there is nothing of a clip to be seen */
  stage: "editing" | "filming" | "ready" | "failed" | null;
  /** How much of it is filmed, up to 1 */
  share: number;
  file: File | null;
  edit: ClipEdit | null;
  /** Which of its parts the preview is in */
  place: number;
  /** What it was before each change, and what was taken back */
  past: readonly ClipEdit[];
  future: readonly ClipEdit[];
};

export const NO_CLIP: ClipState = {
  stage: null,
  share: 0,
  file: null,
  edit: null,
  place: 0,
  past: [],
  future: [],
};

/** The clip that is being made, or was. */
export const useClip = create<ClipState>()(() => NO_CLIP);

export const isFilming = (): boolean => useClip.getState().stage === "filming";

/** Whether this browser can write a video at all. */
export const canFilm = (): boolean =>
  "VideoEncoder" in globalThis && "OfflineAudioContext" in globalThis;
