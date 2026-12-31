import { create } from "zustand";

export type PanelName =
  | "camera"
  | "speed"
  | "length"
  | "texts"
  | "words"
  | "format";

/** What the visitor has taken hold of: the part that is seen, or words on it. */
export type Selected = { type: "part" } | { type: "text"; id: number };

type EditorState = {
  selected: Selected | null;
  /** What is chosen from just now, over the timeline */
  panel: PanelName | null;
  /** Of the timeline, for each second */
  pixels: number;
  /** Whether a hand pulls something on the timeline, which stays there meanwhile */
  isHeld: boolean;
};

const USUAL_PIXELS = 48;
const LEAST_PIXELS = 12;
const MOST_PIXELS = 220;

const AS_OPENED: EditorState = {
  selected: null,
  panel: null,
  pixels: USUAL_PIXELS,
  isHeld: false,
};

/** Where the visitor is in the editor of a clip. */
export const useEditor = create<EditorState>()(() => AS_OPENED);

export const resetEditor = (): void => useEditor.setState(AS_OPENED);

export const openPanel = (panel: PanelName | null): void =>
  useEditor.setState({ panel });

export const select = (selected: Selected | null): void =>
  useEditor.setState({ selected });

/** @param times Of what there is: over 1 it comes nearer */
export const zoomTimeline = (times: number): void =>
  useEditor.setState(({ pixels }) => ({
    pixels: Math.min(Math.max(pixels * times, LEAST_PIXELS), MOST_PIXELS),
  }));
