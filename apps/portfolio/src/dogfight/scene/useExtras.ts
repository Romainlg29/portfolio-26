import { create } from "zustand";

/** Whether there is room for what the picture can do without: see `Extras`. */
export const useExtras = create<{ isOn: boolean }>()(() => ({ isOn: false }));

/** @hot */
export const hasExtras = (): boolean => useExtras.getState().isOn;

/** Told only when it changes, which is a few times in a visit. */
export const tellExtras = (isOn: boolean): void => {
  useExtras.setState({ isOn });
};
