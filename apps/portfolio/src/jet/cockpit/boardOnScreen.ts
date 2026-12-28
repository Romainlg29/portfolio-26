import { create } from "zustand";
import type { Board } from "@/deck/board";

type BoardOnScreen = {
  /** What the wide screen shows in place of its pages, or null */
  board: Board | null;
  press: (id: string) => void;
};

const pressNothing = (): void => {};

/** The menu of a jet in the air: whoever has one puts it on the wide screen. */
export const useBoardOnScreen = create<BoardOnScreen>()(() => ({
  board: null,
  press: pressNothing,
}));

/** @hot */
export const hasBoard = (): boolean =>
  useBoardOnScreen.getState().board !== null;
