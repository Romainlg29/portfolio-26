import { create } from "zustand";
import { type StationName, useRoute } from "@/router";

/** What the visitor's own body does, which takes the camera with it. */
export type Act = "climbIn" | "climbOut" | "ejection";

type Stage = {
  act: Act | null;
  /** Whether the head is in the cockpit already, or still: while one climbs */
  isHeadIn: boolean;
  /** A line that is read when an act is over, or null */
  note: string | null;
};

/** What goes on now. The canopy, the camera and the lights follow it. */
export const useAct = create<Stage>()(() => ({
  act: null,
  isHeadIn: false,
  note: null,
}));

export const beginAct = (act: Act): void => {
  document.documentElement.dataset.act = act;
  useAct.setState((before) => ({
    act,
    note: null,
    // One who turns back halfway is where they are
    isHeadIn: before.act === null ? act !== "climbIn" : before.isHeadIn,
  }));
};

/** Says whether the head is in the cockpit. */
export const placeHead = (isHeadIn: boolean): void => {
  if (useAct.getState().isHeadIn !== isHeadIn) useAct.setState({ isHeadIn });
};

export const endAct = (note: string | null = null): void => {
  if (useAct.getState().act === null) return;

  delete document.documentElement.dataset.act;
  useAct.setState({ act: null, note });
};

export const clearNote = (): void => useAct.setState({ note: null });

/**
 * Where the visitor is, which the address says ahead of them: one who climbs
 * into the cockpit is beside the jet until their head is in it.
 */
export const usePlace = (): StationName => {
  const { station } = useRoute();
  const isHeadIn = useAct((state) => state.isHeadIn);
  const isClimbing = useAct(
    ({ act }) => act === "climbIn" || act === "climbOut",
  );

  if (!isClimbing) return station;

  return isHeadIn ? "cockpit" : "jet";
};
