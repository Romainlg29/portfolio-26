import { create } from "zustand";
import type { PlumeView } from "./PlumeView";

/** The plumes, once they can be drawn: for the camera behind the jet. */
export const useSharedPlumes = create<{ view: PlumeView | null }>()(() => ({
  view: null,
}));

/** Gives them to who draws them again. Returns how to take them back. */
export const sharePlumes = (view: PlumeView | null): (() => void) => {
  useSharedPlumes.setState({ view });

  return () => useSharedPlumes.setState({ view: null });
};
