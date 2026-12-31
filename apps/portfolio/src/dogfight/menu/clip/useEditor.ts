import { create } from "zustand";

/** What is worked on: each has its own controls over the bar of all of them. */
export type EditorMode = "video" | "camera" | "speed" | "text" | "format";

type EditorState = {
  mode: EditorMode;
  /** The words that the visitor has taken hold of */
  textId: number | null;
  /** Whether they are being written, with a keyboard on the screen of a phone */
  isWriting: boolean;
  /** Of the timeline, for each second */
  pixels: number;
  /** Whether a hand pulls something on the timeline, which stays there meanwhile */
  isHeld: boolean;
};

const USUAL_PIXELS = 48;
const LEAST_PIXELS = 12;
const MOST_PIXELS = 220;

const AS_OPENED: EditorState = {
  mode: "video",
  textId: null,
  isWriting: false,
  pixels: USUAL_PIXELS,
  isHeld: false,
};

/** Where the visitor is in the editor of a clip. */
export const useEditor = create<EditorState>()(() => AS_OPENED);

export const resetEditor = (): void => useEditor.setState(AS_OPENED);

export const setMode = (mode: EditorMode): void =>
  useEditor.setState({ mode, textId: null, isWriting: false });

/** Takes hold of words, and shows what can be done with them. */
export const holdText = (textId: number): void =>
  useEditor.setState({ mode: "text", textId });

export const letGoOfText = (): void =>
  useEditor.setState({ textId: null, isWriting: false });

/** @param times Of what there is: over 1 it comes nearer */
export const zoomTimeline = (times: number): void =>
  useEditor.setState(({ pixels }) => ({
    pixels: Math.min(Math.max(pixels * times, LEAST_PIXELS), MOST_PIXELS),
  }));
