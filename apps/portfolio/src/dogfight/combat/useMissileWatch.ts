import { create } from "zustand";

type MissileWatchState = {
  /** Whether a missile of the visitor's is in the air */
  canWatch: boolean;
  /** Whether the picture is that of one, and not from the seat */
  isWatching: boolean;
};

/** What the page shows a key by. Which missile it is, `MissileWatch` knows. */
export const useMissileWatch = create<MissileWatchState>()(() => ({
  canWatch: false,
  isWatching: false,
}));
