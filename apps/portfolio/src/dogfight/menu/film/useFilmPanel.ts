import { create } from "zustand";

export type Sheet = "followed" | "cameras" | "view" | "keys";

type FilmPanel = {
  /** Nobody moved for a while, and the picture has the screen for itself */
  isIdle: boolean;
  /** Put away by the visitor, until they ask for it again */
  isBare: boolean;
  /** What is open over the controls */
  sheet: Sheet | null;
};

const AS_OPENED: FilmPanel = { isIdle: false, isBare: false, sheet: null };

/** What of a replay's controls is to be seen. */
export const useFilmPanel = create<FilmPanel>()(() => AS_OPENED);

export const resetPanel = (): void => useFilmPanel.setState(AS_OPENED);

export const toggleBare = (): void =>
  useFilmPanel.setState(({ isBare }) => ({
    isBare: !isBare,
    isIdle: false,
    sheet: null,
  }));

export const toggleSheet = (sheet: Sheet): void =>
  useFilmPanel.setState((panel) => ({
    isIdle: false,
    isBare: false,
    sheet: panel.sheet === sheet ? null : sheet,
  }));

/** Has the controls back, however they went. */
export const showControls = (): void =>
  useFilmPanel.setState({ isIdle: false, isBare: false });

export const closeSheet = (): void => useFilmPanel.setState({ sheet: null });

/** Whether nothing but the picture is shown. */
export const isPutAway = ({ isIdle, isBare }: FilmPanel): boolean =>
  isIdle || isBare;
